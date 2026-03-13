#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const BASE_URL = process.env.OPENWEBUI_BASE_URL || "http://localhost:3000";
const API_KEY = process.env.OPENWEBUI_API_KEY || "";

function api(path, options = {}) {
  const url = `${BASE_URL.replace(/\/$/, "")}${path}`;
  const headers = { "Content-Type": "application/json", ...options.headers };
  if (API_KEY) headers.Authorization = `Bearer ${API_KEY}`;
  return fetch(url, { ...options, headers });
}

const server = new Server(
  {
    name: "openwebui",
    version: "0.1.0",
  },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "openwebui_list_models",
      description: "List all models available in Open WebUI (Ollama, OpenAI, etc.)",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "openwebui_list_chats",
      description: "List recent chat sessions in Open WebUI",
      inputSchema: {
        type: "object",
        properties: {
          limit: { type: "number", description: "Max number of chats to return", default: 20 },
        },
      },
    },
    {
      name: "openwebui_chat",
      description: "Send a message to a model in Open WebUI and get a completion (non-streaming)",
      inputSchema: {
        type: "object",
        required: ["model", "message"],
        properties: {
          model: { type: "string", description: "Model ID as shown in Open WebUI" },
          message: { type: "string", description: "User message content" },
        },
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  if (name === "openwebui_list_models") {
    const res = await api("/api/models");
    if (!res.ok) {
      const text = await res.text();
      return { content: [{ type: "text", text: `Error: ${res.status} ${text}` }], isError: true };
    }
    const data = await res.json();
    const list = Array.isArray(data) ? data : data?.data || data?.models || [];
    const summary = list.map((m) => m.id || m.name || m).join(", ") || "No models";
    return { content: [{ type: "text", text: summary || JSON.stringify(data, null, 2) }] };
  }
  if (name === "openwebui_list_chats") {
    const res = await api("/api/chats");
    if (!res.ok) {
      const text = await res.text();
      return { content: [{ type: "text", text: `Error: ${res.status} ${text}` }], isError: true };
    }
    const data = await res.json();
    const list = Array.isArray(data) ? data : data?.data || data?.chats || [];
    const limit = Math.min(args?.limit ?? 20, 50);
    const slice = list.slice(0, limit);
    const summary = slice.map((c) => `${c.id || c.chat_id}: ${(c.title || c.name || "Untitled").slice(0, 60)}`).join("\n") || "No chats";
    return { content: [{ type: "text", text: summary || JSON.stringify(data, null, 2) }] };
  }
  if (name === "openwebui_chat") {
    const model = args?.model;
    const message = args?.message;
    if (!model || !message) {
      return { content: [{ type: "text", text: "Missing required: model, message" }], isError: true };
    }
    const res = await api("/api/chat/completions", {
      method: "POST",
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: message }],
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      return { content: [{ type: "text", text: `Error: ${res.status} ${text}` }], isError: true };
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? JSON.stringify(data, null, 2);
    return { content: [{ type: "text", text: content }] };
  }
  return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
});

const transport = new StdioServerTransport();
await server.connect(transport);
