import { createInterface } from "readline";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { HumanMessage, SystemMessage, AIMessage } from "@langchain/core/messages";
import { z } from "zod";
import { tool } from "@langchain/core/tools";

const SYSTEM_PROMPT = `
    you are an helpful ai assistant with tool which you can use and should use if necessary

    always use the response format (responseFormatterTool) for giving the response
`

const messages = [new SystemMessage(SYSTEM_PROMPT)];

const ResponseFormatter = z.object({
    title: z.string().describe("the title of query question or convertion"),
    mainHeading: z.string().describe("the heading what is the main content of the convertion response "),
    content: z.string().describe("a detailed response of user query"),
    followup_question: z.string().describe("A followup question the user could ask"),
});

const responseFormatterTool = tool(async () => { }, {
    name: "responseFormatter",
    schema: ResponseFormatter,
});


const readInput = createInterface({
    input: process.stdin,
    output: process.stdout
});

const googleGeminiClient = new ChatGoogleGenerativeAI({
    model: "gemini-2.0-flash",
    apiKey: "",
    temperature: 0,
    maxRetries: 2,
    maxOutputTokens: 100,
    stopSequences: ["STOP"],

}).withStructuredOutput(ResponseFormatter);



const runExample = async (userInput) => {
    messages.push(new HumanMessage(userInput));
    const response = await googleGeminiClient.invoke(messages);

    messages.push(response);
    return response;
};

const main = async () => {
    while (true) {
        const userInput = await new Promise((resolve) => {
            readInput.question("user: ", resolve);
        });

        const aiResponse = await runExample(userInput);
        console.log(aiResponse);


    }
};

main();
