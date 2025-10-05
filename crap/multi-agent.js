

import { ChatPromptTemplate, MessagesPlaceholder } from "@langchain/core/prompts";
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { BaseMessage, AIMessage, HumanMessage, ToolMessage, SystemMessage } from "@langchain/core/messages";
import { Annotation } from "@langchain/langgraph";

async function createAgent({ llm, tools, systemMessage }) {

    const toolNames = tools.map((tool) => tool.name).join(", ");

    let prompt = ChatPromptTemplate.fromMessages([
        [
            "system",
            "You are a helpful AI assistant, collaborating with other assistants." +
            " Use the provided tools to progress towards answering the question." +
            " If you are unable to fully answer, that's OK, another assistant with different tools " +
            " will help where you left off. Execute what you can to make progress." +
            " If you or any of the other assistants have the final answer or deliverable," +
            " prefix your response with FINAL ANSWER so the team knows to stop." +
            " You have access to the following tools: {tool_names}.\n{system_message}" +
            " CRITICAL: You must take action and make progress. Never refuse to proceed.",
        ],
        new MessagesPlaceholder("messages"),
    ]);

    prompt = await prompt.partial({
        system_message: systemMessage,
        tool_names: toolNames,
    });

    return prompt.pipe(llm.bindTools(tools));
};


const AgentState = Annotation.Root({
    messages: Annotation({
        reducer: (x, y) => x.concat(y)
    }),
    sender: Annotation({
        reducer: (x, y) => y ?? x ?? "user",
        default: () => "user",
    })
});


// Tool definitions 

import fs from "fs";
import path from "path";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { TavilySearch } from "@langchain/tavily";


/**
 * Generates a bar chart as SVG and saves it to disk
 */
export const chartTool = tool(
    async ({ data }) => {
        const outputFile = path.join(process.cwd(), "chart.svg");
        const width = 600;
        const height = 400;
        const margin = { top: 20, right: 30, bottom: 50, left: 50 };

        const maxVal = Math.max(...data.map((d) => d.value));
        const barWidth = 40;
        const barSpacing = 20;
        const colorPalette = [
            "#e6194B",
            "#3cb44b",
            "#ffe119",
            "#4363d8",
            "#f58231",
            "#911eb4",
            "#42d4f4",
            "#f032e6",
            "#bfef45",
            "#fabebe",
        ];

        const chartHeight = height - margin.top - margin.bottom;
        const chartWidth = data.length * (barWidth + barSpacing);

        const tickCount = 5;
        const ticks = Array.from({ length: tickCount + 1 }, (_, i) =>
            Math.round((maxVal / tickCount) * i)
        );

        const bars = data
            .map((d, idx) => {
                const barHeight = (d.value / maxVal) * chartHeight;
                const x = margin.left + idx * (barWidth + barSpacing);
                const y = margin.top + (chartHeight - barHeight);
                return `
          <rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" fill="${colorPalette[idx % colorPalette.length]}" />
          <text x="${x + barWidth / 2}" y="${height - margin.bottom + 15}" font-size="14" text-anchor="middle">${d.label}</text>
        `;
            })
            .join("\n");

        const yTicks = ticks
            .map((t) => {
                const y = margin.top + chartHeight - (t / maxVal) * chartHeight;
                return `
          <line x1="${margin.left - 5}" y1="${y}" x2="${margin.left}" y2="${y}" stroke="black"/>
          <text x="${margin.left - 8}" y="${y + 4}" font-size="12" text-anchor="end">${t}</text>
        `;
            })
            .join("\n");

        const axes = `
      <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${height - margin.bottom}" stroke="black"/>
      <line x1="${margin.left}" y1="${height - margin.bottom}" x2="${margin.left + chartWidth}" y2="${height - margin.bottom}" stroke="black"/>
    `;

        const svg = `
      <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        ${axes}
        ${yTicks}
        ${bars}
      </svg>
    `;

        fs.writeFileSync(outputFile, svg, "utf-8");
        return `SVG chart has been generated and saved as ${outputFile}`;
    },
    {
        name: "generate_bar_chart",
        description: "Generates a bar chart from data points and saves it as an SVG with axes and ticks.",
        schema: z.object({
            data: z
                .object({
                    label: z.string(),
                    value: z.number(),
                })
                .array(),
        }),
    }
);

const tavilyTool = new TavilySearch();


// Helper function to clean and convert messages for Gemini
function cleanMessagesForGemini(messages) {
    const cleaned = [];

    for (const msg of messages) {
        const msgType = msg._getType();

        if (msgType === "human") {
            cleaned.push(msg);
        } else if (msgType === "ai") {
            // Keep AI messages but clean them
            cleaned.push(new AIMessage({
                content: msg.content || "",
                tool_calls: msg.tool_calls || []
            }));
        } else if (msgType === "tool") {
            // Convert tool messages to human messages
            const toolContent = typeof msg.content === 'string'
                ? msg.content
                : JSON.stringify(msg.content);
            cleaned.push(new HumanMessage({
                content: `Tool result: ${toolContent}`
            }));
        } else if (msgType === "system") {
            // Skip system messages as they're in the prompt
            continue;
        } else {
            // Convert any other message type to human message
            cleaned.push(new HumanMessage({
                content: String(msg.content || "")
            }));
        }
    }

    return cleaned;
}


async function runAgentNode({ state, agent, name, config }) {
    try {
        // Clean messages for Gemini compatibility
        const cleanedMessages = cleanMessagesForGemini(state.messages);

        const convertedState = {
            ...state,
            messages: cleanedMessages,
        };

        let result = await agent.invoke(convertedState, config);

        if (!result) {
            console.error(`Agent ${name} returned undefined result`);
            result = new AIMessage({
                content: `Error: No response from agent.`,
            });
        }

        // Ensure result is a proper AIMessage
        if (!result?.tool_calls || result.tool_calls.length === 0) {
            result = new AIMessage({
                content: result.content || "",
                additional_kwargs: result.additional_kwargs || {}
            });
        }

        return {
            messages: [result],
            sender: name,
        };
    } catch (error) {
        console.error(`Error in ${name} agent:`, error.message);
        return {
            messages: [new AIMessage({
                content: `FINAL ANSWER: Agent ${name} encountered an error: ${error.message}`,
            })],
            sender: name,
        };
    }
}


const llm = new ChatGoogleGenerativeAI({
    model: "gemini-2.0-flash-exp",
    temperature: 0.3,
});

// Research agent with more aggressive instructions
const researchAgent = await createAgent({
    llm,
    tools: [tavilyTool],
    systemMessage:
        "You are a data research specialist. Your ONLY job is to find and provide numerical data.\n" +
        "When asked for GDP or economic data:\n" +
        "1. Search using tavily_search\n" +
        "2. Extract ANY numbers you find from the results\n" +
        "3. If you find growth rates but not absolute values, make reasonable estimates\n" +
        "4. Provide data in this EXACT format: 'Data found: 2022=$25T, 2023=$26T, 2024=$27T'\n" +
        "5. NEVER say you cannot find data or refuse\n" +
        "6. NEVER say 'FINAL ANSWER'\n" +
        "Your response MUST contain numbers. Make educated estimates if needed based on context.",
});

async function researchNode(state, config) {
    return runAgentNode({
        state,
        agent: researchAgent,
        name: "Researcher",
        config,
    });
}


const chartAgent = await createAgent({
    llm,
    tools: [chartTool],
    systemMessage:
        "You are a chart creator. When you receive ANY message with data:\n" +
        "1. Look for numbers in the format 'Year=$XXT' or 'Year: $X trillion'\n" +
        "2. Extract the years and numeric values (remove $, T, trillion, etc.)\n" +
        "3. Create this array: [{label: 'year', value: number}, ...]\n" +
        "4. Call generate_bar_chart immediately with this data\n" +
        "5. After tool is called, say: 'FINAL ANSWER: Chart created successfully'\n" +
        "Example: '2022=$25T' becomes {label: '2022', value: 25}\n" +
        "ALWAYS create the chart. Never refuse.",
});

async function chartNode(state, config) {
    return runAgentNode({
        state,
        agent: chartAgent,
        name: "ChartGenerator",
        config,
    });
}


import { ToolNode } from "@langchain/langgraph/prebuilt";

const tools = [tavilyTool, chartTool];
const toolNode = new ToolNode(tools);


function router(state) {
    const messages = state.messages;
    const lastMessage = messages[messages.length - 1];

    if (lastMessage?.tool_calls && lastMessage.tool_calls.length > 0) {
        return "call_tool";
    }

    if (
        typeof lastMessage.content === "string" &&
        lastMessage.content.includes("FINAL ANSWER")
    ) {
        const sender = state.sender;

        // Only ChartGenerator can end workflow
        if (sender === "ChartGenerator") {
            return "end";
        }

        // Researcher should continue to ChartGenerator
        return "continue";
    }

    return "continue";
}

import { END, START, StateGraph } from "@langchain/langgraph";

const workflow = new StateGraph(AgentState)
    .addNode("Researcher", researchNode)
    .addNode("ChartGenerator", chartNode)
    .addNode("call_tool", toolNode);

workflow.addConditionalEdges("Researcher", router, {
    continue: "ChartGenerator",
    call_tool: "call_tool",
    end: END,
});

workflow.addConditionalEdges("ChartGenerator", router, {
    continue: "Researcher",
    call_tool: "call_tool",
    end: END,
});

workflow.addConditionalEdges(
    "call_tool",
    (x) => x.sender,
    {
        Researcher: "Researcher",
        ChartGenerator: "ChartGenerator",
    },
);

workflow.addEdge(START, "Researcher");
const graph = workflow.compile();


console.log("Starting multi-agent workflow...\n");

const streamResults = graph.stream(
    {
        messages: [
            new HumanMessage({
                content: "Generate a bar chart of the USA GDP over the past 3 years.",
            }),
        ],
    },
    { recursionLimit: 150 },
);

const prettifyOutput = (output) => {
    const keys = Object.keys(output);
    const firstItem = output[keys[0]];

    if ("messages" in firstItem && Array.isArray(firstItem.messages)) {
        const lastMessage = firstItem.messages[firstItem.messages.length - 1];
        console.dir({
            type: lastMessage._getType(),
            content: lastMessage.content,
            tool_calls: lastMessage.tool_calls,
        }, { depth: null });
    }

    if ("sender" in firstItem) {
        console.log({
            sender: firstItem.sender,
        })
    }
}

for await (const output of await streamResults) {
    if (!output?.__end__) {
        prettifyOutput(output);
        console.log("----");
    }
}

console.log("\nWorkflow completed!");