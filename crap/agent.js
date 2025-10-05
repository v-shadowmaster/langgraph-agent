
import readline from "readline";

import { TavilySearch } from '@langchain/tavily';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { MemorySaver } from '@langchain/langgraph';
import { HumanMessage } from '@langchain/core/messages';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { StateGraph, MessagesAnnotation } from '@langchain/langgraph';

// Initialize tools
const searchTool = new TavilySearch({ maxResults: 3 });
const tools = [searchTool];
const toolNode = new ToolNode(tools);

// Initialize checkpointer for conversation memory
const checkPointer = new MemorySaver();

// Terminal input interface
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// Initialize LLM with tools and system prompt
const llm = new ChatGoogleGenerativeAI({
    model: "gemini-2.0-flash",
    temperature: 0
}).bindTools(tools);

// System prompt to encourage autonomous tool use
const SYSTEM_PROMPT = `You are a helpful AI assistant with access to search tools. 

IMPORTANT: When you need current information, real-time data, or don't know something, USE the search tool IMMEDIATELY without asking permission. Never say things like "Would you like me to search?" or "Should I look that up?" - just search directly.

Examples of when to search automatically:
- Current statistics, rankings, or data
- Recent events or news
- Information you're uncertain about
- Specific facts you don't know

Be proactive and helpful by using your tools when needed.`;

// Decide whether to call tools or end
function shouldCallTools({ messages }) {
    const lastMessage = messages[messages.length - 1];

    if (lastMessage.tool_calls?.length) return "tools";
    return "__end__";
}

// Call the LLM with system prompt injected
async function callModel(state) {
    // Inject system prompt if not already present
    const messages = state.messages;
    const hasSystemPrompt = messages.some(msg =>
        msg._getType() === 'system' ||
        (msg.content && msg.content.includes('helpful AI assistant with access to search tools'))
    );

    let messagesToSend = messages;
    if (!hasSystemPrompt) {
        messagesToSend = [
            { role: 'system', content: SYSTEM_PROMPT },
            ...messages
        ];
    }

    const response = await llm.invoke(messagesToSend);
    return { messages: [response] };
}

// Build the workflow graph
const workFlow = new StateGraph(MessagesAnnotation)
    .addNode("agent", callModel)
    .addEdge("__start__", "agent")
    .addNode("tools", toolNode)
    .addEdge("tools", "agent")
    .addConditionalEdges("agent", shouldCallTools);

const app = workFlow.compile({ checkpointer: checkPointer });

// Main conversation loop
async function main() {
    console.log("🤖 LangGraph Agent Started (type 'exit' to quit)\n");

    while (true) {
        const input = await new Promise((resolve) => {
            rl.question("user: ", resolve);
        });

        // Exit condition
        if (input.toLowerCase() === 'exit') {
            console.log("👋 Goodbye!");
            rl.close();
            process.exit(0);
        }

        try {
            // Invoke the agent
            const llmAnswer = await app.invoke(
                { messages: [new HumanMessage(input)] },
                { configurable: { thread_id: "1234" } }
            );

            // Get the last message
            const lastMessage = llmAnswer.messages[llmAnswer.messages.length - 1];

            // Display response
            console.log(`\nagent: ${lastMessage.content}\n`);

        } catch (error) {
            console.error("❌ Error:", error.message);
        }
    }
}

main().catch(console.error);