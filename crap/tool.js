import fs from "fs";
import path from "path";
import { tool } from "@langchain/core/tools";
import { z } from "zod";

/**
 * Generates a bar chart as SVG and saves it to disk,
 * including axes, tick marks, and labels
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

        // Compute scaling
        const chartHeight = height - margin.top - margin.bottom;
        const chartWidth = data.length * (barWidth + barSpacing);

        // Y-axis ticks
        const tickCount = 5;
        const ticks = Array.from({ length: tickCount + 1 }, (_, i) =>
            Math.round((maxVal / tickCount) * i)
        );

        // Bars and labels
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

        // Y-axis lines and labels
        const yTicks = ticks
            .map((t) => {
                const y = margin.top + chartHeight - (t / maxVal) * chartHeight;
                return `
          <line x1="${margin.left - 5}" y1="${y}" x2="${margin.left}" y2="${y}" stroke="black"/>
          <text x="${margin.left - 8}" y="${y + 4}" font-size="12" text-anchor="end">${t}</text>
        `;
            })
            .join("\n");

        // Axes lines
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

// ESM standalone check
import url from "url";
if (url.fileURLToPath(import.meta.url) === process.argv[1]) {
    (async () => {
        const result = await chartTool.func({
            data: [
                { label: "Apples", value: 100 },
                { label: "Bananas", value: 200 },
                { label: "Cherries", value: 150 },
            ],
        });
        console.log(result);
    })();
}
