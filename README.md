# Floatcheck

An editorial agent for SOL supply claims. It catches a mistake that two perfectly reasonable numbers can hide. An AI writer can copy **total supply** into a sentence about **circulating supply**. In the recorded example that changes the claim by nearly 45 million SOL.

[Open the interactive demo](https://soho7895-blip.github.io/floatcheck-sol/) · [Data provided by CoinGecko](https://www.coingecko.com/en/coins/solana) · [Solana RPC](https://solana.com/docs/rpc/http/getsupply)

![A recorded total supply figure mislabeled as circulating. The editor suggests a correction.](docs/images/warning.png)

## Try it in a minute

1. Open the demo on **Recorded pair**. Choose **Try a label mix-up**. The source check passes while the draft fails.
2. Click **Recheck with 594.33M SOL**. Both sources support that rounded figure for this observation.
3. Switch to **Test · Supply drift** and **Test · Stale source**. Review and hold decisions suppress the suggested edit. Export JSON to inspect the evidence.
4. Switch to **Live network** to request a fresh pair. The public Solana endpoint can reject browser requests with HTTP 403. In that case the hosted page shows the unverified CoinGecko observation, withholds the draft and offers no edit. For both live sources, run the local server below. A failed request never silently falls back to the recording.

## Run locally

Node.js 22 or newer. No external packages, signing, API key or account required. The CLI, local server and MCP share one decision engine.

```sh
git clone https://github.com/soho7895-blip/floatcheck-sol.git
cd floatcheck-sol
npm test
npm start
```

Open [the local desk](http://127.0.0.1:4187/). The server binds to loopback. See [.env.example](.env.example) for optional settings. Export them in your shell or use `node --env-file=.env server.mjs` with a local copy.

```sh
node agent.mjs replay circulating 639.19M
node agent.mjs replay circulating 594.33M
node agent.mjs drift
node agent.mjs stale
node agent.mjs capture
node agent.mjs watch circulating 594.33M
```

The watcher polls every 180 seconds by default. It emits a JSON line for the initial observation, a transition when the source decision or claim verdict changes, and a heartbeat otherwise. Stop it with Ctrl+C. `FLOATCHECK_SECONDS` accepts 60 to 86400 seconds. `FLOATCHECK_REPLAY=1` selects the recording for CLI capture, watch and MCP. The UI chooses its own mode. `npm run pages` rebuilds the static files in `docs/`.

## Connect an AI editor

Start `node agent.mjs mcp` as a stdio MCP server from an MCP client. Replace the absolute path in this client configuration.

```json
{
  "mcpServers": {
    "floatcheck": {
      "command": "node",
      "args": ["/absolute/path/to/floatcheck-sol/agent.mjs", "mcp"]
    }
  }
}
```

Try this instruction in your client.

> Check the draft “639.19M SOL is circulating” with audit_sol_supply. Preserve the figure's precision. If the tool requests an edit, run the proposed replacement through the tool again. Quote a current figure only when the result is live and the editor accepts it. Include both source times, the finalized slot, the mode and the attribution. Withhold the claim if either source is missing.

The AI client extracts the field and quantity. Floatcheck accepts an empty object to inspect sources, or both `field` and `quantity`, for example `{"field":"circulating","quantity":"639.19M"}`. Only the selected SOL data is fetched. The draft stays local to the client and tool. The watcher and arithmetic run deterministically without model calls. The tool cannot post, trade or sign.

| Decision | What the agent does |
| --- | --- |
| HOLD | Withholds evidence-based edits on missing, inconsistent, future-dated or stale data. |
| REVIEW | Escalates a supply discrepancy above 10 basis points in either field. |
| PASS | Checks the draft at its displayed precision against both sources. A source pass alone says nothing about the draft. |
| REQUEST_EDIT | Proposes a new figure only after it passes the same two-source test. A client must recheck it. |
| ACCEPT_FIGURE | The figure and field are supported for this observation. Check the mode before using it. |

## How Coingecko API is used

[Data provided by CoinGecko](https://www.coingecko.com/en/coins/solana). The public [coins/markets endpoint](https://docs.coingecko.com/reference/coins-markets) supplies SOL identity, circulating supply, total supply and the last update time. The agent matches the asset ID and symbol, measures each signed difference as `10,000 × (CoinGecko − Solana) / Solana` and tests both sources against the draft's rounding interval. A request failure blocks the check. Repeated requests within one minute share an observation or its failure in the local process. The hosted version makes direct requests and caches within a tab.

## How Solana is used

The agent requests [getSupply](https://solana.com/docs/rpc/http/getsupply) at finalized commitment on mainnet, checks that circulating and non-circulating amounts add up to the total, and requests [getBlockTime](https://solana.com/docs/rpc/http/getblocktime) for the returned slot. It converts lamports to approximate SOL. The slot link identifies the block. The export records the supply observation, which a block link by itself cannot reconstruct.

![Both reported measures and the finalized supply breakdown](docs/images/desk.png)

## Reproducibility and limitations

The [recorded pair](sample.json) was collected on 13 December 2026 at 05:09:19 UTC with [slot 480885051](https://explorer.solana.com/block/480885051). Replay evaluates it at capture time. The two labeled simulations modify one timestamp or one supply field in a copy. Live checks use the current clock. The source age and time gap limits are 300 seconds, with 10 seconds of clock skew allowed. The 10 bp threshold is an editorial policy. Different provider definitions and update times can explain discrepancies. They do not establish a mint or burn. JavaScript numbers lack lamport-level precision at this scale. Use this tool for rounded research figures.

![A simulated stale source makes the editor withhold the claim](docs/images/stale.png)

## Project scope

Built from scratch on 13 December 2026 for the Long Tail AI Agents with Coingecko Data track with AI coding assistance. The collector, comparison rules, editor, watcher, MCP adapter, UI and tests were built during the event. This project checks native SOL supply only.
