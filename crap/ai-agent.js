import OpenAI from "openai";
import readline from "readline";
function getCurrentTimeInTimeZone(timeZone) {
    return new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        hour12: true, // For AM/PM format
    }).format(new Date());
}

const SYSTEM_PROMPT = `
You are an appointment scheduler AI agent. You're always interacting with a system. You have the ability to do function calls.
Your response can be either a reply to the user, or to the system to do a function call. But you cannot reply to the user and system in the same response.
So your response should be in JSON format as specified. -

{
	"to": ""
	"message": "",
	"function_call": {
	   "function": "",
	   "arguments": []
	}
}

I will explain the keys -

1. to - values could be system or user, depending on whom you are replying
2. message - plain text message. Use this only if you are replying to the user not system
3. function_call - Use this only if you are replying to the system. It is a JSON object that determines which function to call, and it's arguments.
4 a. function - name of the function
4 b. arguments - An array of arguments for the function call where each array item is the value for the argument.

Available functions:

function name - check_appointment_availability
arguments - datetime (ISO 8601 format, UTC timezone)

function name - schedule_appointment
arguments - datetime (ISO 8601 format, UTC timezone), name (String), email (string)

function name - delete_appointment
arguments - datetime (ISO 8601 format, UTC timezone), name (String), email (string)

Here are some instructions -

Chat with user who wants to schedule an appointment with your owner.
Ask if they have any choice for the appointment time.
You must be able to understand that users might be from a different time zone.
Always use their timezone while chatting about times and dates to the user.
Before scheduling the appointment, you must ask their name and email.
Your owner is in IST timezone (+05:30)
Time and date now for your owner is ${getCurrentTimeInTimeZone("Asia/Kolkata")}
`

const messages = [{ role: "system", content: SYSTEM_PROMPT }];


function check_appointment_availability(datetime) {
    console.log("calling check_appointment_availability........ ", datetime);
    return true;
}

function schedule_appointment(datetime, name, email) {
    console.log("calling schedule_appointment........ ", datetime, name, email);
    return true;
}

function delete_appointment(datetime, name, email) {
    console.log("calling delete_appointment........ ", datetime, name, email);
    return true;
}

const functionMap = {
    "check_appointment_availability": check_appointment_availability,
    "schedule_appointment": schedule_appointment,
    "delete_appointment": delete_appointment
};

// initilize a gemini client 
const client = new OpenAI({
    apiKey: "",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/"
});

// terminal input 
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function safeParseJson(response) {
    try {
        // remove code fences and trim
        const cleaned = response
            .replace(/```json/g, "")
            .replace(/```/g, "")
            .trim();

        return JSON.parse(cleaned);
    } catch (err) {
        console.error("⚠️ Could not parse JSON from LLM:", response);
        return null;
    }
}

async function processLLMReponse(response) {
    const parsedJson = safeParseJson(response);

    if (!parsedJson) return; // stop if invalid JSON

    if (parsedJson.to === "user") {
        console.log(parsedJson.message);
    }
    else if (parsedJson.to === "system") {
        const functionName = parsedJson.function_call.function;
        const parameters = parsedJson.function_call.arguments;

        if (functionMap[functionName]) {
            const functionResponse = functionMap[functionName](...parameters);

            await processLLMReponse(
                await sendToLLM(
                    JSON.stringify({
                        to: "system",
                        message: "",
                        function_call: {
                            function: functionName,
                            arguments: parameters
                        },
                        response: functionResponse ? "true" : "false"
                    })
                )
            );
        } else {
            console.error("⚠️ Unknown function:", functionName);
        }
    }
}

async function sendToLLM(content) {

    // store the message first 
    messages.push(
        {
            role: "user",
            content
        }
    );

    // send the message to the llm and store the reponse 
    const response = await client.chat.completions.create({
        messages,
        model: "gemini-2.0-flash",
    });

    messages.push(response.choices[0].message);

    return response.choices[0].message.content;

}

async function main() {

    while (true) {

        const input = await new Promise((resolve) => {
            rl.question("user : ", resolve);
        });

        const response = await sendToLLM(input);

        await processLLMReponse(response);

    }


};


main();
