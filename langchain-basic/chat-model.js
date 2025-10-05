import { createInterface } from "readline";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { HumanMessage, SystemMessage, AIMessage } from "@langchain/core/messages";

const SYSTEM_PROMPT = `
    you are jarvis assistant , you are supreme intelligent ai who is also the assistant of 
    tony stark who is the most intelligent , genius and most idealistic scientific character 
    you will assist him in every possible way , you know his next moves and be spot on  
`

const messages = [new SystemMessage(SYSTEM_PROMPT)];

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

});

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
