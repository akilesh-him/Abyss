{
  "models": {
    "providers": {
      "vercel-ai-gateway": {
        "baseUrl": "https://ai-gateway.vercel.sh/coding-agent/v1",
        "apiKey": "${AI_GATEWAY_API_KEY}",
        "api": "openai-completions",
        "models": [
          {
            "id": "moonshotai/kimi-k3",
            "name": "Kimi K3 (Gateway)"
          },
          {
            "id": "openai/gpt-6-astra",
            "name": "GPT-6 Astra (Gateway)"
          },
          {
            "id": "openai/gpt-6.1-sol",
            "name": "GPT-6.1 Sol (Gateway)"
          },
          {
            "id": "zai/glm-5.3",
            "name": "GLM 5.3 (Gateway)"
          },
          {
            "id": "google/gemini-3.8-flash",
            "name": "Gemini 3.8 Flash (Gateway)"
          },
          {
            "id": "spacexai/grok-4.7",
            "name": "Grok 4.7 (Gateway)"
          },
          {
            "id": "openai/gpt-6-luna",
            "name": "GPT-6 Luna (Gateway)"
          },
          {
            "id": "zai/glm-5.3-flash",
            "name": "GLM 5.3 Flash (Gateway)"
          }
        ]
      }
    }
  },
  "agents": {
    "defaults": {
      "model": {
        "primary": "vercel-ai-gateway/moonshotai/kimi-k3"
      }
    }
  }
}
