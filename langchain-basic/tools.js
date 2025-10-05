// defining tools 


// tool is a just a function 

import { tool } from "@langchain/core/tools"
import z from "zod";

const multiply = tool(({ a, b }) => {
    return a * b;
}, {
    name: "multiplication_tool",
    description: "Multiply two numbers",
    schema: z.object({
        a: z.number(),
        b: z.number()
    })
});


console.log(await multiply.invoke({ a: 2, b: 3 }))


// name -> name of the tool
// description -> a detailed description what the tool does
// schema -> what is the structure of input


/*
Best practices
When designing tools to be used by models, keep the following in mind:

Tools that are well-named, correctly-documented and properly type-hinted are easier for models to use.
Design simple and narrowly scoped tools, as they are easier for models to use correctly.
Use chat models that support tool-calling APIs to take advantage of tools.
*/

// creating a custom tool 
const adderSchema = z.object({
    a: z.number(),
    b: z.number(),
});

const customTool = tool(async ({ a, b }) => {
    const sum = a + b;
    return `sum of ${a} and ${b} = ${a + b}`

},
    {
        name: "adder",
        description: "Adds two numbers together",
        schema: adderSchema,
    }

)

console.log(await customTool.invoke({ a: 10, b: 30 }))


const randomIntToolSchema = z.object({
    min: z.number(),
    max: z.number(),
    size: z.number(),
});
const generateRandomInts = tool(
    async ({ min, max, size }) => {
        const array = [];
        for (let i = 0; i < size; i++) {
            array.push(Math.floor(Math.random() * (max - min + 1)) + min);
        }
        return [
            `Successfully generated array of ${size} random ints in [${min}, ${max}] , [${array}]`,
            array,
        ];
    },
    {
        name: "generateRandomInts",
        description: "Generate size random ints in the range [min, max].",
        schema: randomIntToolSchema,
        responseFormat: "content_and_artifact",
    }
);

console.log(await generateRandomInts.invoke({
    name: "generateRandomInts",
    args: { min: 0, max: 9, size: 10 },
    id: "123", // required
    type: "tool_call",
}))

