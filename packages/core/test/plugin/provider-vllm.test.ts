import { Config } from "@opencode/core/config"
import { ConfigProviderPlugin } from "@opencode/core/config/plugin/provider"
import { Model } from "@opencode/core/model"
import { Plugin } from "@opencode/core/plugin"
import { PluginHost } from "@opencode/core/plugin/host"
import { ProviderPlugins } from "@opencode/core/plugin/provider"
import { Provider } from "@opencode/core/provider"
import { Document, Info } from "@opencode/schema/config"
import { describe, expect } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { testEffect } from "../lib/effect"
import { PluginTestLayer } from "./fixture"

const it = testEffect(Layer.merge(PluginTestLayer, Config.testLayer()))
const decode = Schema.decodeUnknownSync(Info)

describe("Config-only providers", () => {
  it.effect("registers zero built-in providers and loads only configured endpoints", () =>
    Effect.gen(function* () {
      expect(ProviderPlugins).toEqual([])

      const providers = yield* Provider.Service
      const models = yield* Model.Service
      const config = yield* Config.Test
      const plugin = yield* Plugin.Service
      const host = yield* PluginHost.make(plugin, "test")

      yield* ConfigProviderPlugin.Plugin.effect(host)
      expect(yield* providers.available()).toEqual([])
      expect(yield* models.available()).toEqual([])

      yield* config.setEntries([
        new Document({
          type: "document",
          info: decode({
            model: "vllm-qwen/Qwen/Qwen2.5-Coder-32B-Instruct",
            providers: {
              "vllm-qwen": {
                name: "Qwen Coder",
                settings: { baseURL: "https://qwen.internal.lan/v1", apiKey: "sk-qwen" },
                models: {
                  "Qwen/Qwen2.5-Coder-32B-Instruct": {
                    name: "Qwen 2.5 Coder 32B",
                    limit: { context: 65_536, output: 8_192 },
                  },
                },
              },
              "vllm-deepseek": {
                name: "DeepSeek R1",
                settings: { baseURL: "https://deepseek.internal.lan/v1", apiKey: "sk-ds" },
                models: {
                  "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B": { name: "DeepSeek R1 32B" },
                },
              },
            },
          }),
        }),
      ])

      const host2 = yield* PluginHost.make(plugin, "test-configured")
      yield* ConfigProviderPlugin.Plugin.effect(host2)

      const available = yield* models.available()
      expect(available.map((m) => `${m.providerID}/${m.id}`).toSorted()).toEqual([
        "vllm-deepseek/deepseek-ai/DeepSeek-R1-Distill-Qwen-32B",
        "vllm-qwen/Qwen/Qwen2.5-Coder-32B-Instruct",
      ])
      expect((yield* providers.get(Provider.ID.make("vllm-qwen")))?.package).toBe(
        "@opencode/ai/providers/openai-compatible",
      )
      expect((yield* models.default())?.id).toBe(Model.ID.make("Qwen/Qwen2.5-Coder-32B-Instruct"))
    }),
  )
})
