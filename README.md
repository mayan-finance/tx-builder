# Mayan Transaction Builder API

A RESTful API service that generates unsigned transactions for cross-chain swaps powered by [Mayan Finance](https://mayan.finance). This service wraps the [@mayanfinance/swap-sdk](https://www.npmjs.com/package/@mayanfinance/swap-sdk) to provide a simple HTTP interface for fetching quotes and building transactions across Solana, Sui, and EVM chains.

## Disclaimer

> **Security Recommendation**: The Mayan team strongly recommends using the [@mayanfinance/swap-sdk](https://www.npmjs.com/package/@mayanfinance/swap-sdk) directly in your application for enhanced security and control. If you choose to use this service, we recommend running it yourself rather than relying on third-party hosted instances.
>
> **Using the Mayan-hosted endpoint (`https://tx-builder.mayan.finance`) is at your own risk.** While we maintain this endpoint for convenience, self-hosting provides better security guarantees for production applications handling user funds.

## Features

- **Multi-chain Support**: Build transactions for Solana, Sui, and 10+ EVM chains
- **Multiple Bridge Protocols**: SWIFT, MCTP, Fast MCTP, Wormhole, BLINK, and more
- **Quote Fetching**: Get competitive quotes with automatic route optimization
- **Token Discovery**: Fetch the Mayan token list per chain or across every chain
- **Permit Support**: EIP-2612 permit signatures for gasless token approvals
- **Monochain Swaps**: Single-chain token swaps with DEX aggregation
- **Quote Signature Verification**: Cryptographic verification of all quotes
- **Prometheus Metrics**: Built-in metrics endpoint for monitoring

## Supported Chains

| Chain Category | Networks |
|---------------|----------|
| **EVM** | Ethereum, Base, Arbitrum, Optimism, Polygon, Avalanche, BSC, Linea, Unichain, Sonic, HyperEVM, Monad, Elysium\*, Robinhood\* |
| **SVM** | Solana, Fogo |
| **Sui** | Sui |

\* Reachable through [BLINK quotes](#blink-quotes) only.

## Prerequisites

- [Bun](https://bun.sh) v1.0 or later
- RPC endpoints for the chains you want to support

## Installation

```bash
# Clone the repository
git clone https://github.com/mayan-finance/tx-builder.git
cd tx-builder

# Install dependencies
bun install
```

## Configuration

Create a `.env` file based on `.env.example`:

```bash
cp .env.example .env
```

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `3000` |
| `EXPECTED_SIGNER_ADDRESS` | Quote signature verification address | Mayan signer |
| `SOLANA_RPC_URL` | Solana RPC endpoint | Public RPC |
| `SUI_GRPC_URL` | Sui gRPC endpoint (preferred transport) | Public gRPC (`https://fullnode.mainnet.sui.io:443`) |
| `SUI_RPC_URL` | Sui JSON-RPC endpoint — only used when set to a custom (non-public-fullnode) provider and `SUI_GRPC_URL` is unset. Mysten has shut JSON-RPC down on the public fullnode, so pointing this at `fullnode.mainnet.sui.io` falls back to gRPC. | Public RPC |
| `FOGO_RPC_URL` | Fogo RPC endpoint | Public RPC |
| `ETHEREUM_RPC_URL` | Ethereum RPC endpoint | Public RPC |
| `BASE_RPC_URL` | Base RPC endpoint | Public RPC |
| `ARBITRUM_RPC_URL` | Arbitrum RPC endpoint | Public RPC |
| `POLYGON_RPC_URL` | Polygon RPC endpoint | Public RPC |
| `AVALANCHE_RPC_URL` | Avalanche RPC endpoint | Public RPC |
| `BSC_RPC_URL` | BSC RPC endpoint | Public RPC |
| `OPTIMISM_RPC_URL` | Optimism RPC endpoint | Public RPC |
| `UNICHAIN_RPC_URL`, `LINEA_RPC_URL`, `SONIC_RPC_URL`, `HYPEREVM_RPC_URL`, `MONAD_RPC_URL`, `ELYSIUM_RPC_URL`, `ROBINHOOD_RPC_URL` | RPC endpoints of the other EVM chains | Public RPC |
| `BLINK_ENABLED` | Set to `false` to stop offering and building [BLINK quotes](#blink-quotes) on every API version | `true` |

The EVM RPC endpoints are read by `POST /permit-params` and `POST /approval`, and by `POST /build` for BLINK quotes only (gasless orders, and deposits built with `allowBlinkEvmDirectTransfer`). Building any other quote type makes no EVM RPC call.

## Running the Server

### Development mode (with hot reload)

```bash
bun run dev
```

### Production mode

```bash
bun run start
```

### Type checking

```bash
bun run typecheck
```

The server will start at `http://localhost:3000` by default.

## Running with Docker

### Build the image

```bash
docker build -t mayan-tx-builder .
```

### Run the container

```bash
docker run -d \
  -p 3000:3000 \
  -e EXPECTED_SIGNER_ADDRESS=0x... \
  -e SOLANA_RPC_URL=https://your-solana-rpc.com \
  -e SUI_RPC_URL=https://your-sui-rpc.com \
  --name mayan-tx-builder \
  mayan-tx-builder
```

### Using Docker Compose

```yaml
version: '3.8'
services:
  tx-builder:
    build: .
    ports:
      - "3000:3000"
    environment:
      - PORT=3000
      - EXPECTED_SIGNER_ADDRESS=0x...
      - SOLANA_RPC_URL=https://your-solana-rpc.com
      - FOGO_RPC_URL=https://rpc.fogo.network
      - SUI_RPC_URL=https://your-sui-rpc.com
    restart: unless-stopped
```

Then run:

```bash
docker compose up -d
```

## Authentication

If you have a Mayan API key, pass it on every request as the `x-api-key` HTTP header. This applies to all endpoints that talk to Mayan's backend — `/tokens`, `/tokens/all`, `/quote`, `/build`, `/submit` and, for BLINK quotes, `/approval` and `/permit-params`. The header is optional; requests without an API key are still served at the standard public-RPC rate limits.

```bash
curl -H "x-api-key: YOUR_API_KEY" \
  "http://localhost:3000/quote?fromToken=...&fromChain=base&..."
```

```typescript
fetch('http://localhost:3000/quote?' + params, {
  headers: { 'x-api-key': process.env.MAYAN_API_KEY },
});
```

The server forwards the key to `@mayanfinance/swap-sdk` for upstream quoting / swap construction — it is never logged or stored. Do not pass the API key as a query parameter.

## API Endpoints

### API Versions

The API has two versions. They share every request and response format, and a quote fetched from one version can be built on the other.

- **Version 1** is the unversioned paths (`/quote`, `/build`, …). Nothing an existing integration sends has changed meaning, so it needs no change.
- **Version 2** is the same paths under `/v2` (`/v2/quote`, `/v2/build`, …). Use it for new integrations.

The two differ in two places:

| | Version 1 | Version 2 |
|---|---|---|
| [BLINK quotes](#blink-quotes) from `/quote` | Only when the request has `blink=true` | By default; `blink=false` leaves them out |
| `GET /forwarder-address` | Served | Not served. [`POST /v2/approval`](#get-approval-erc20) names the contract to approve for every quote type |

The rest of this document writes paths without the prefix. Unless noted, each one is served under `/v2` as well.

### Health Check

```
GET /health
```

Returns server status.

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2024-01-15T12:00:00.000Z"
}
```

---

### Get Forwarder Address

```
GET /forwarder-address
```

Returns the Mayan Forwarder contract address. Users must approve this address to spend their ERC20 tokens before executing swaps.

**Version 1 only.** The forwarder pulls the input token for every quote type except BLINK, so version 2 has [`POST /approval`](#get-approval-erc20) instead, which answers per quote.

**Response:**
```json
{
  "success": true,
  "forwarderAddress": "0x337685fdaB40D39bd02028545a4FfA7D287cC3E2",
  "description": "Mayan Forwarder contract address. Approve this address to spend your ERC20 tokens before swapping."
}
```

**Usage:** Before executing an EVM swap with ERC20 tokens, you must either:
1. **Pre-approve** the forwarder address using the standard ERC20 `approve()` function
2. **Use permit signature** via the `/permit-params` endpoint (for tokens that support EIP-2612)

See [ERC20 Token Approval](#erc20-token-approval) section for detailed examples.

---

### Fetch Token List (single chain)

```
GET /tokens
```

Returns the Mayan-supported token list for a single chain. Thin wrapper around the SDK's `fetchTokenList(chain, nonPortal?, tokenStandards?, apiKey?)`.

**Query Parameters:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `chain` | string | Yes | Chain name (e.g. `solana`, `base`, `sui`, `hyperevm`). |
| `nonPortal` | boolean | No | If `true`, also include tokens that are **not** bridged through Wormhole/Portal. Defaults to the SDK default (`false`). |
| `tokenStandards` | string | No | Comma-separated list (or repeated key) restricting which token standards to return. Allowed values: `native`, `erc20`, `spl`, `spl2022`, `suicoin`, `hypertoken`. |

Both `?tokenStandards=erc20,native` and `?tokenStandards=erc20&tokenStandards=native` are accepted.

**Example:**

```bash
curl "http://localhost:3000/tokens?chain=base&tokenStandards=erc20,native"
```

**Response:**

```json
{
  "success": true,
  "tokens": [
    {
      "name": "USDC",
      "symbol": "USDC",
      "mint": "EfqRM8ZGWhDTKJ7BHmFvNagKVu3AxQRDQs8WMMaoBCu6",
      "contract": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      "chainId": 8453,
      "wChainId": 30,
      "decimals": 6,
      "logoURI": "https://...",
      "coingeckoId": "usd-coin",
      "supportsPermit": true,
      "verified": true,
      "standard": "erc20"
    }
  ]
}
```

The server forwards the `x-api-key` header to the SDK when present.

---

### Fetch Token List (all chains)

```
GET /tokens/all
```

Returns the Mayan-supported token list for every chain, keyed by chain name. Thin wrapper around the SDK's `fetchAllTokenList(tokenStandards?, apiKey?)`.

**Query Parameters:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `tokenStandards` | string | No | Comma-separated list (or repeated key) restricting which token standards to return. Allowed values: `native`, `erc20`, `spl`, `spl2022`, `suicoin`, `hypertoken`. |

**Example:**

```bash
curl "http://localhost:3000/tokens/all?tokenStandards=native"
```

**Response:**

```json
{
  "success": true,
  "tokens": {
    "solana":   [ { "symbol": "SOL", "standard": "native", ... } ],
    "base":     [ { "symbol": "ETH", "standard": "native", ... } ],
    "arbitrum": [ { "symbol": "ETH", "standard": "native", ... } ]
  }
}
```

The server forwards the `x-api-key` header to the SDK when present.

---

### Prometheus Metrics

```
GET /metrics
```

Returns Prometheus-formatted metrics for monitoring. This endpoint is always accessible without authentication.

**Available Metrics:**
- `api_requests_total` - Total API requests by endpoint, method, and status
- `api_request_duration_seconds` - Request duration histogram
- Default Node.js metrics (CPU, memory, event loop, etc.)

**Example Prometheus scrape config:**
```yaml
scrape_configs:
  - job_name: 'mayan-tx-builder'
    static_configs:
      - targets: ['localhost:3000']
    metrics_path: '/metrics'
```

---

### Fetch Quote

```
GET /quote
```

Fetches swap quotes from Mayan's routing engine.

**Query Parameters:**
```
GET /quote?fromToken=0x833589fcd6edb6e08f4c7c32d4f71b54bda02913&fromChain=base&toToken=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&toChain=solana&amountIn64=3000000&slippageBps=auto&swift=true
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `fromToken` | string | Yes | Source token address |
| `fromChain` | string | Yes | Source chain name |
| `toToken` | string | Yes | Destination token address |
| `toChain` | string | Yes | Destination chain name |
| `amountIn64` | string | Yes* | Amount in smallest unit (recommended) |
| `amount` | number | Yes* | Amount in token decimals |
| `slippageBps` | string \| number | Yes | `"auto"` or basis points (50 = 0.5%) |
| `swift` | boolean | No | Enable SWIFT protocol |
| `mctp` | boolean | No | Enable MCTP protocol |
| `fastMctp` | boolean | No | Enable Fast MCTP protocol |
| `wormhole` | boolean | No | Enable Wormhole protocol |
| `monoChain` | boolean | No | Single-chain swap mode |
| `gasless` | boolean | No | Enable gasless transactions |
| `gasDrop` | number | No | Native token to receive on destination |
| `referrer` | string | No | Referrer address |
| `referrerBps` | number | No | Referrer fee in basis points |
| `guaranteedOutput` | boolean | No | Guaranteed-output quote mode (defaults to `true` in the SDK) |
| `blink` | boolean | No | [BLINK quotes](#blink-quotes). `/quote` offers them only when this is `true`; `/v2/quote` offers them unless this is `false` |
| `destinationAddress` | string | No | Recipient on the destination chain. Together with `swapperAddress` it turns a BLINK price preview into a quote that can be built |
| `swapperAddress` | string | No | Wallet that signs the swap on the source chain |
| `refundAddress` | string | No | Source-chain wallet that receives refunds (defaults to `swapperAddress`). A BLINK order is bound to it — see [`refundAddress`](#refundaddress-custom-refund-address) |
| `mpsDeposit` | boolean | No | Request a Mayan Payment Service deposit address quote — the returned quote carries `mpsDepositAddress` and users simply send tokens there instead of signing a swap transaction |
| `mpsUserId` | string | No | Mayan Payment Service user id, forwarded with `mpsDeposit` quotes |

*Either `amountIn64` or `amount` is required. `amountIn64` is recommended for precision.

**Response:**
```json
{
  "success": true,
  "quotes": [
    {
      "type": "SWIFT",
      "fromToken": { ... },
      "toToken": { ... },
      "expectedAmountOut": "2985000",
      "minAmountOut": "2970075",
      "signature": "0x...",
      ...
    }
  ]
}
```

#### Deposit address (Mayan Payment Service)

If you want to receive funds via a deposit address — users simply send tokens to a generated address instead of signing swap transactions — fetch the quote with `mpsDeposit: true` (plus your `mpsUserId`). The returned quote carries the generated address in `mpsDepositAddress`; no `/build` call is needed. See the [Mayan Payment Service docs](https://docs.mayan.finance/payment-service).

---

### Fetch Quote (POST — for `extraInstructions`, `solanaBridgeOptions` and `referrers`)

```
POST /quote
```

`@mayanfinance/swap-sdk` v13+ calls Mayan's quoter via HTTP POST by default. This route mirrors that flow: it accepts the same fields as `GET /quote` plus structured options that can't be expressed in a query string — `extraInstructions`, `solanaBridgeOptions` and `referrers`.

If you pass `extraInstructions`, `solanaBridgeOptions` or `referrers` to `GET /quote`, the server returns a `400 INVALID_REQUEST` pointing you here.

**Request Body:**
```json
{
  "fromToken": "So11111111111111111111111111111111111111112",
  "fromChain": "solana",
  "toToken": "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  "toChain": "arbitrum",
  "amountIn64": "250000000",
  "slippageBps": "auto",

  "extraInstructions": {
    "instructions": [
      {
        "programId": "YourProgram1111111111111111111111111111111",
        "accounts": [
          { "pubkey": "...", "isSigner": false, "isWritable": true }
        ],
        "data": "BASE64_ENCODED_INSTRUCTION_DATA"
      }
    ],
    "lookupTables": []
  }
}
```

All the fields accepted by `GET /quote` are also accepted in the JSON body. The response shape is identical to `GET /quote`.

#### `extraInstructions` (Solana-only)

When you need to pack your own Solana instructions (a pre-swap token transfer, a wrap step, any custom on-chain action) into the **same** transaction as the Mayan swap, describe them here so the quoter sizes a swap route that leaves room for them. The backend picks instructions whose combined size fits inside a single v0 transaction (under the UDP/MTU packet limit).

| Field | Type | Description |
|-------|------|-------------|
| `instructions` | `InstructionInfo[]` | Your extra instructions. See type below. |
| `lookupTables` | `string[]` (optional) | Base58 ALT addresses your instructions rely on, so the quoter can size the transaction correctly. |

```typescript
type SolanaKeyInfo = {
  pubkey: string;       // base58
  isSigner: boolean;
  isWritable: boolean;
};

type InstructionInfo = {
  programId: string;    // base58
  accounts: SolanaKeyInfo[];
  data: string;         // base64-encoded instruction data
};
```

`extraInstructions` is a **sizing hint** only — you are still responsible for appending those same instructions to the on-chain transaction yourself before signing.

#### `solanaBridgeOptions` (Solana source only)

Forwarded to the SDK as-is, with one transport detail: `customPayload` is sent over the wire as a **hex string** and converted to bytes server-side.

| Field | Type | Description |
|-------|------|-------------|
| `forceSkipCctpInstructions` | `boolean` | Bypass CCTP instructions in the bundled tx. |
| `skipProxyMayanInstructions` | `boolean` | Skip Mayan proxy instructions. |
| `customPayload` | `string` (hex) | Custom payload bytes encoded as a hex string. |

See the [@mayanfinance/swap-sdk README](https://www.npmjs.com/package/@mayanfinance/swap-sdk) for the full semantics of each option.

#### `referrers` (multiple referrer fees)

When the referrer fee should be split between more than one wallet, pass `referrers` instead of the single `referrer`/`referrerBps` params (mixing them returns `400 INVALID_REQUEST`). Each entry sets its own wallet address and fee share in bps (an integer, up to 255 bps per referrer):

```json
{
  "fromToken": "...",
  "fromChain": "avalanche",
  "toToken": "...",
  "toChain": "solana",
  "amountIn64": "250000000",
  "slippageBps": "auto",

  "referrers": {
    "evm": [
      { "address": "FIRST EVM WALLET", "bps": 10 },
      { "address": "SECOND EVM WALLET", "bps": 5 }
    ],
    "solana": [
      { "address": "FIRST SOLANA WALLET", "bps": 10 },
      { "address": "SECOND SOLANA WALLET", "bps": 5 }
    ]
  }
}
```

A quote is bound to the referrer list it was fetched with: pass the **same** `referrers` object as `params.referrerAddresses` when calling `POST /build`, otherwise the build fails with a mixed-referrer mismatch error. If you have a single referrer wallet per network type, keep using `referrer`/`referrerBps` — `referrers` is only needed when the fee is split between multiple wallets.

---

### Build Transaction

```
POST /build
```

Builds an unsigned transaction from a signed quote.

**Request Body:**
```json
{
  "quote": { /* Quote object from /quote response */ },
  "params": {
    "swapperAddress": "0xYourWalletAddress",
    "destinationAddress": "RecipientAddress",
    "signerChainId": 8453
  }
}
```

**Parameters by Chain:**

| Chain | Required Params |
|-------|-----------------|
| **EVM** | `swapperAddress`, `destinationAddress`, `signerChainId`, `permit` (optional) |
| **HyperCore (withdraw)** | `swapperAddress`, `destinationAddress` (`signerChainId` not needed) |
| **Solana** | `swapperAddress`, `destinationAddress` |
| **Sui** | `swapperAddress`, `destinationAddress` |

**Optional params (all chains):**

| Param | Type | Description |
|-------|------|-------------|
| `referrerAddresses` | object | Single referrer wallet per network type (`{ "evm": "0x..", "solana": "..", "sui": ".." }`), or — when the quote was fetched with the `referrers` option — the same multi-referrer object |
| `customPayload` | string (hex) | Custom payload bytes |
| `refundAddress` | string | Source-chain address that receives the refund if the order cannot be completed (defaults to `swapperAddress`). Honoured by SWIFT and BLINK quotes. See below. |
| `swiftRefundAddress` | string | Older name of `refundAddress`, **SWIFT quotes only, EVM/Solana source**. Still accepted and unchanged. |
| `allowBlinkEvmDirectTransfer` | boolean | **BLINK quotes from EVM only** — let the deposit be a plain token transfer that needs no approval. Off by default; read [the warning](#direct-transfer-allowblinkevmdirecttransfer) before enabling it. |

#### `refundAddress` (custom refund address)

By default, an order that cannot be completed refunds to the swapper wallet on the source chain. Pass `refundAddress` to receive refunds at a different source-chain address — useful when the initiating wallet cannot receive funds back.

- **SWIFT**: honoured. Gasless SWIFT orders must refund to the order signer: fetch the quote with `gasless: false` to use a custom refund address (HyperCore withdraws are the exception and accept it). Not supported for swaps from Sui.
- **BLINK**: honoured, but the order is bound to its refund address when the quote is issued. Send the same `refundAddress` to `/quote` and to `/build`; a different one (or none) fails the build.
- **MCTP and Fast MCTP** refund to the destination address, **Wormhole and monochain** to the swapper. A `refundAddress` naming any other wallet returns `400 INVALID_REQUEST`.

`swiftRefundAddress` is the previous name of this param and keeps its exact behaviour: it is only accepted on `SWIFT` quotes (`400 INVALID_REQUEST` for other quote types) and not for swaps from Sui. When both names are sent they must hold the same address.

**EVM Response:**
```json
{
  "success": true,
  "transaction": {
    "chainCategory": "evm",
    "quoteType": "SWIFT",
    "gasless": false,
    "transaction": {
      "to": "0x337685fdaB40D39bd02028545a4FfA7D287cC3E2",
      "data": "0x...",
      "value": "0",
      "chainId": 8453
    }
  }
}
```

**EVM Gasless Response** (quotes with `"gasless": true` — this covers SWIFT gasless orders, HyperCore withdraws and BLINK gasless orders): instead of transaction calldata, the response carries EIP-712 typed data. The client flow is identical for every gasless transaction — no need to know which kind it is:

1. `signature = wallet.signTypedData(typedData.domain, typedData.types, typedData.value)`
2. `POST /submit` with `{ transaction, signature }` — the `transaction` object echoed back unchanged

```json
{
  "success": true,
  "transaction": {
    "chainCategory": "evm",
    "quoteType": "SWIFT",
    "gasless": true,
    "typedData": {
      "domain": { /* EIP-712 domain */ },
      "types": { /* EIP-712 types */ },
      "value": { /* EIP-712 message */ }
    },
    "submitParams": { /* optional opaque relay data - do not inspect, echo back to /submit unchanged */ }
  }
}
```

> **Token allowance for gasless orders**: if the input token allowance is not already in place, fetch permit typed data from [`POST /permit-params`](#get-permit-parameters-erc20) (it automatically targets the right spender for gasless quotes), have the user sign it, and pass the resulting `permit` in `params` when calling `POST /build`. It is then carried inside `submitParams` to the relayer. If `/permit-params` responds with `required: false` (e.g. HyperCore withdraws, or a gasless BLINK order whose allowance is already in place), skip the permit entirely. For a token that cannot sign permits, [`POST /approval`](#get-approval-erc20) returns the approve transaction to send instead.

**Solana Response:**
```json
{
  "success": true,
  "transaction": {
    "chainCategory": "svm",
    "quoteType": "SWIFT",
    "transaction": "AgABCN+DnsP6ICr2...",
    "signers": ["base58EncodedKeypair..."]
  }
}
```

The serialized `transaction` is already partially signed by any SDK-generated ephemeral signers (e.g. PDA-seed keypairs) — clients only need to sign as the swapper before broadcasting. The `signers` field is preserved for backwards compatibility; re-signing with those keypairs is a harmless no-op (Ed25519 is deterministic, so the signature bytes are identical).

**Sui Response:**
```json
{
  "success": true,
  "transaction": {
    "chainCategory": "sui",
    "quoteType": "MCTP",
    "transaction": "AAACAQACAg..."
  }
}
```

---

### Submit (Gasless Transactions)

```
POST /submit
```

Relays a signed gasless build result to the Mayan relayer. Send the `transaction` object exactly as returned by `POST /build` together with the user's EIP-712 signature over its `typedData`. The order kind (SWIFT gasless order, HyperCore withdraw, BLINK gasless order) is detected internally — clients use the exact same request and get the exact same response shape for all of them.

**Request Body:**
```json
{
  "transaction": { /* gasless transaction object from POST /build, unchanged */ },
  "signature": "0x..."
}
```

Gasless orders from Solana and Sui exist for [BLINK quotes](#gasless-blink-orders) only. There the user signs the sponsored transaction itself instead of typed data, so the request carries the signed transaction (Solana) or the transaction signature (Sui) — see that section.

A submission the relayer refuses is returned as `400` with the relayer's own error code, for example `BLINK_BAD_SIGNATURE` or `BLINK_SUBMIT_THROTTLED` (a submission for the same quote is still in flight — retry shortly). `SUBMIT_FAILED` means the order for this quote has already failed: fetch a new quote and build again.

**Response:**
```json
{
  "success": true,
  "orderId": "0x..."
}
```

`orderId` can be used to track the order on the Mayan explorer.

---

### Get Permit Parameters (ERC20)

```
POST /permit-params
```

Gets EIP-2612 permit parameters for gasless token approvals. The spender is derived from the quote automatically: for gasless SWIFT quotes the permit targets the Mayan Swift contract (which pulls the tokens when the relayer submits the order); for BLINK quotes it targets Blink's router, or Permit2 (for an unlimited amount) when the order is gasless; for all other quotes it targets the Mayan Forwarder.

When the quote needs no permit at all — native gas token input (`fromToken` is the zero address), a HyperCore withdraw (`fromChain: "hypercore"`), a BLINK direct transfer, or a gasless BLINK order whose allowance is already in place — the endpoint responds with `required: false` and no `permitParams`:

```json
{
  "success": true,
  "required": false
}
```

**Request Body:**
```json
{
  "quote": { /* Quote object */ },
  "walletAddress": "0xYourWalletAddress",
  "deadline": "1705320000"
}
```

`deadline` is optional (one hour from now by default). For BLINK quotes also send `allowBlinkEvmDirectTransfer` with the same value you will send to `POST /build`.

**Response:**
```json
{
  "success": true,
  "required": true,
  "permitParams": {
    "domain": {
      "name": "USD Coin",
      "version": "2",
      "chainId": 8453,
      "verifyingContract": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"
    },
    "types": {
      "Permit": [
        { "name": "owner", "type": "address" },
        { "name": "spender", "type": "address" },
        { "name": "value", "type": "uint256" },
        { "name": "nonce", "type": "uint256" },
        { "name": "deadline", "type": "uint256" }
      ]
    },
    "value": {
      "owner": "0x...",
      "spender": "0x...",
      "value": "3000000",
      "nonce": 0,
      "deadline": "1705320000"
    }
  }
}
```

---

### Get Approval (ERC20)

```
POST /approval
```

Tells you what the wallet must approve before swapping a quote from an EVM chain, for **any** quote type. The contract that pulls the input token depends on the route — the Mayan Forwarder, a gasless Swift contract, Blink's deposit contract, or Permit2 — so ask here instead of assuming the forwarder.

**Request Body:**
```json
{
  "quote": { /* Quote object */ },
  "walletAddress": "0xYourWalletAddress"
}
```

For BLINK quotes also send `allowBlinkEvmDirectTransfer` with the same value you will send to `POST /build`.

**Response** when the swap spends an ERC20 allowance:
```json
{
  "success": true,
  "required": true,
  "token": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  "spender": "0x...",
  "amount": "5000000",
  "approveAmount": "5000000",
  "allowanceEnough": false,
  "transactions": [
    { "to": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "data": "0x095ea7b3...", "value": "0x0", "chainId": 8453 }
  ]
}
```

| Field | Description |
|-------|-------------|
| `spender` | The contract to approve |
| `amount` | The allowance the swap spends |
| `approveAmount` | What an approve transaction should grant: `amount`, or unlimited when the spender is Permit2 (gasless BLINK — approved once per token) |
| `allowanceEnough` | Whether the wallet's current allowance already covers the swap |
| `transactions` | Ready-to-send approve transactions, to send in order. Empty when `allowanceEnough` is `true`. Usually one; two for USDT on Ethereum when its allowance must be reset first |

When nothing has to be approved — native input, a non-EVM source chain, a HyperCore withdraw, or a BLINK direct transfer — the response is `{ "success": true, "required": false }`.

```typescript
const approval = await (await fetch('http://localhost:3000/approval', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ quote, walletAddress: wallet.address }),
})).json();

if (approval.required && !approval.allowanceEnough) {
  for (const tx of approval.transactions) {
    await (await wallet.sendTransaction(tx)).wait();
  }
}
```

---

### BLINK Quotes

BLINK is Mayan's inventory-backed route: usually the fastest one, with the price fixed when the quote is issued. `/v2/quote` offers it **by default**, next to the other quote types, and it often ranks first; send `blink=false` to leave it out. `/quote` ([version 1](#api-versions)) offers it only when the request has `blink=true`.

Swapping a BLINK quote differs from the other quote types:

- the order is bound to its recipient, signer and refund address **when the quote is fetched**;
- the ERC20 approval goes to Blink's deposit contract, not to the Mayan Forwarder;
- a gasless BLINK order is signed differently on each chain.

#### Price previews and quotes that can be built

What a BLINK quote is good for depends on how it was fetched:

- **Without `destinationAddress` and `swapperAddress`** it is a *price preview*. It shows the route and the price, has no `blinkQuote` field, and **cannot be built**. Use it to display prices before the wallets are known.
- **With both addresses** (plus `refundAddress` to refund somewhere other than the swapper) it carries its order in `blinkQuote` and can be built:

```
GET /v2/quote?fromToken=0x833589fcd6edb6e08f4c7c32d4f71b54bda02913&fromChain=base&toToken=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&toChain=solana&amountIn64=5000000&slippageBps=auto&destinationAddress=<recipient>&swapperAddress=<signer wallet>
```

Fetching the quote with the addresses before building it is up to the client. `POST /build`, `POST /approval` and `POST /permit-params` answer a price preview with `400` and the code `QUOTE_INCOMPLETE`:

```json
{
  "success": false,
  "error": "Incomplete BLINK quote: it was fetched without destinationAddress and swapperAddress, so it carries no order and cannot be built. Fetch the quote again with destinationAddress and swapperAddress (the wallet that signs the swap) and build that one.",
  "code": "QUOTE_INCOMPLETE"
}
```

> **Building `quotes[0]`**: on `/v2/quote`, send `destinationAddress` and `swapperAddress` whenever the quote is meant to be built. Without them a BLINK price preview can rank first, and building it fails with `QUOTE_INCOMPLETE`.
>
> **Integrations that predate BLINK** call version 1, which returns no BLINK quote unless asked, so they keep receiving the quote types they know. To add BLINK to one, send `blink=true` (or move to `/v2`) together with the two addresses and follow the steps below.

- A BLINK order carries no payload or memo, so a request with `payload`, `memoHex` or `solanaBridgeOptions.customPayload` never gets a BLINK quote back. If BLINK is the only route on offer, `/quote` answers `400` with the code `PAYLOAD_NOT_SUPPORTED`; nothing has to be changed in the request.
- A quote also stays a price preview when the addresses are not valid on their chains.
- BLINK quotes have `"type": "BLINK"`. Other quote types are returned next to them; pick by `type` if you want to prefer or avoid BLINK.
- A BLINK quote **expires 30 minutes** after it is issued; building it after that fails, so fetch a new one. Send the built transaction promptly and never replay an old one.
- Not offered for HyperCore routes, same-chain swaps or deposit-address (`mpsDeposit`) quotes.

#### Building and sending

Call `POST /build` as for any other quote, with the same `destinationAddress` (and `refundAddress`, if any) the quote was fetched with. `referrerAddresses` must also match the quote. `customPayload` and `swiftRefundAddress` are rejected.

- **EVM**: the response has the usual `{ to, data, value, chainId }` shape. Before sending it, make sure the allowance is in place with [`POST /approval`](#get-approval-erc20) or a permit from [`POST /permit-params`](#get-permit-parameters-erc20) — both name the right contract. Approving the Mayan Forwarder does nothing for a BLINK deposit.
- **Solana**: a regular transaction, signed and sent like any other build.
- **Sui**: a regular transaction. When the route starts with a swap on Sui (input token differs from the token Blink locks), the transaction only *opens* the swap: it moves the input into the wallet's own Sui address balance and allows Blink to swap and deposit it within five minutes. If Blink does not execute it, nothing has left the wallet, but the tokens then sit in the address balance rather than in coin objects.

#### Direct transfer (`allowBlinkEvmDirectTransfer`)

For an ERC20 input on EVM, Blink can accept a plain token `transfer` to its escrow with the quote hash appended to the calldata. It needs no approval and the least gas. It is off by default; pass `"allowBlinkEvmDirectTransfer": true` in the `/build` params to allow it. The server still falls back to the normal deposit when the order does not allow it or when the swapper address has code (a Safe, an ERC-4337 account, an EIP-7702 delegated wallet).

When the build is a direct transfer the response says so:

```json
{
  "chainCategory": "evm",
  "quoteType": "BLINK",
  "gasless": false,
  "directTransfer": true,
  "transaction": { "to": "<input token>", "data": "0xa9059cbb...", "value": "0x00", "chainId": 8453 }
}
```

> **Warning — funds can get stuck.** Blink recognises a direct transfer only by the calldata of the transaction itself. Send `to` and `data` **exactly as returned**, as a top-level transaction **from the swapper wallet**. If it is wrapped in a batch or multicall, sent through a smart account or a relayer, or has anything appended to its calldata, the tokens reach the escrow without an order attached and are **not refunded automatically**. Do not enable this unless you control how the transaction is sent, and leave it off for smart accounts that are not deployed yet (they have no code to detect).

Send the same flag to `/approval` and `/permit-params` so they describe the same deposit; with a direct transfer they answer `required: false`.

#### Gasless BLINK orders

Fetch the quote with `gasless=true` as well. The returned quote has `"gasless": true`, the build returns something to sign instead of something to send, and `POST /submit` relays it. `orderId` in the response is the id to track the order with on the Mayan explorer (`BLINK_<quote hash>`).

**EVM** — identical to every other gasless order: sign `typedData`, post `{ transaction, signature }`. The typed data is a Permit2 transfer, so Permit2 needs an allowance on the input token once per token and wallet. `POST /permit-params` returns the permit for it when it is missing (pass the signed `permit` to `/build`, no gas needed), and `POST /approval` returns the approve transaction for tokens that cannot sign permits.

**Solana** — the build has `"gasless": true` and a transaction whose fee payer is the Blink sponsor, so it cannot be broadcast by the client. Sign it as the swapper and submit the signed transaction:

```typescript
const tx = VersionedTransaction.deserialize(Buffer.from(transaction.transaction, 'base64'));
tx.sign([userKeypair]); // or your wallet's signTransaction

await fetch('http://localhost:3000/submit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    transaction, // the build result, unchanged
    signedTransaction: Buffer.from(tx.serialize()).toString('base64'),
  }),
});
```

The transaction carries a recent blockhash: sign and submit it within about a minute.

**Sui** — the build has `"gasless": true` and a transaction whose gas is owned by the Blink sponsor. Sign its bytes and submit the signature:

```typescript
const bytes = Uint8Array.from(Buffer.from(transaction.transaction, 'base64'));
const { signature } = await keypair.signTransaction(bytes);

await fetch('http://localhost:3000/submit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ transaction, signature }),
});
```

A gasless order is accepted once per quote: always submit the exact build you signed, and fetch a new quote after a failed one.

#### Rate limits

Building a BLINK transaction reads Blink's API from this server without an API key, on a per-IP budget. When it is spent, `POST /build` answers `429` with code `RATE_LIMITED`; retry shortly.

---

### HyperCore (Hyperliquid Core) as a Destination

Since `@mayanfinance/swap-sdk` v13.3.0, depositing into HyperCore **no longer requires a separate user permit signature**. Fetch a quote with `toChain: "hypercore"` and call `POST /build` exactly like any other destination — the resulting transaction already handles the HyperCore deposit end-to-end from the user's single swap signature.

The `params.usdcPermitSignature` field on `POST /build` is preserved for backwards compatibility but is now a no-op for HyperCore destinations. New integrations should leave it unset.

Pass the user's HyperCore destination address (an EVM-style `0x…` address) as `params.destinationAddress`. The choice between **USDC (spot)** and **USDC (perps)** is encoded automatically by the `toToken` returned in the quote.

> **Sui → HyperCore is temporarily disabled** in this release; the SDK throws on that combination. A dedicated entry point will ship in the next release.

See the [@mayanfinance/swap-sdk README](https://www.npmjs.com/package/@mayanfinance/swap-sdk) for the full HyperCore notes.

> **Note on `POST /hypercore/permit-params`**: This endpoint still exists for backwards compatibility with older clients, but it is no longer needed — see above. New integrations should ignore it.

### HyperCore as a Source (Withdraw)

Withdrawing from HyperCore (`fromChain: "hypercore"`) is supported for **SWIFT gasless quotes only**. The user signs Hyperliquid EIP-712 typed data with their EVM wallet — no on-chain transaction and no gas needed on their side.

```typescript
// 1. Fetch a gasless quote from hypercore
const quoteParams = new URLSearchParams({
  fromToken: '0x0000000000000000000000000000000000000000', // USDC (perps); spot is 0x...ffff
  fromChain: 'hypercore',
  toToken: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
  toChain: 'arbitrum',
  amount: '20',
  slippageBps: 'auto',
  swift: 'true',
  gasless: 'true',
});
const { quotes } = await (await fetch(`http://localhost:3000/quote?${quoteParams}`)).json();

// 2. Build — returns typed data instead of a transaction (signerChainId not needed)
const { transaction } = await (await fetch('http://localhost:3000/build', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    quote: quotes[0],
    params: {
      swapperAddress: '0xYourWalletAddress',
      destinationAddress: '0xRecipientOnArbitrum',
    },
  }),
})).json();

// 3. Sign the Hyperliquid typed data
const signature = await wallet.signTypedData(
  transaction.typedData.domain,
  transaction.typedData.types,
  transaction.typedData.value
);

// 4. Submit — the relayer executes the withdraw
const { orderId } = await (await fetch('http://localhost:3000/submit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ transaction, signature }),
})).json();
```

The exact same flow applies to regular SWIFT gasless EVM orders — fetch a gasless quote, build, sign `typedData`, post `{ transaction, signature }` to `/submit`, track via `orderId`.

## Usage Examples

### JavaScript/TypeScript

```typescript
// 1. Fetch a quote
const quoteParams = new URLSearchParams({
  fromToken: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  fromChain: 'base',
  toToken: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  toChain: 'solana',
  amountIn64: '3000000',
  slippageBps: 'auto',
  swift: 'true',
});

const quoteResponse = await fetch(`http://localhost:3000/quote?${quoteParams}`);
const { quotes } = await quoteResponse.json();
const quote = quotes[0];

// 2. Build the transaction
const buildResponse = await fetch('http://localhost:3000/build', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    quote,
    params: {
      swapperAddress: '0xYourWalletAddress',
      destinationAddress: 'YourSolanaAddress',
      signerChainId: 8453,
    },
  }),
});

const { transaction } = await buildResponse.json();

// 3. Sign and send the transaction using your wallet
// For EVM:
const tx = {
  to: transaction.transaction.to,
  data: transaction.transaction.data,
  value: transaction.transaction.value,
  chainId: transaction.transaction.chainId,
};
const txResponse = await wallet.sendTransaction(tx);
```

### With ERC20 Permit (Gasless Approval)

```typescript
// 1. Fetch quote (same as above)
// ...

// 2. Get permit parameters
const permitResponse = await fetch('http://localhost:3000/permit-params', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    quote,
    walletAddress: '0xYourWalletAddress',
  }),
});

const { permitParams } = await permitResponse.json();

// 3. Sign the permit
const signature = await wallet.signTypedData(
  permitParams.domain,
  permitParams.types,
  permitParams.value
);

const sig = ethers.Signature.from(signature);
const permit = {
  value: permitParams.value.value,
  deadline: permitParams.value.deadline,
  v: sig.v,
  r: sig.r,
  s: sig.s,
};

// 4. Build transaction with permit
const buildResponse = await fetch('http://localhost:3000/build', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    quote,
    params: {
      swapperAddress: '0xYourWalletAddress',
      destinationAddress: 'YourSolanaAddress',
      signerChainId: 8453,
      permit,
    },
  }),
});
```

### Solana Transaction

```typescript
import { Connection, VersionedTransaction } from '@solana/web3.js';

// After building the transaction...
// The returned tx is already partially signed by any SDK-generated ephemeral
// signers (PDA-seed keypairs); the client only needs to sign as the swapper.
const txBuffer = Buffer.from(transaction.transaction, 'base64');
const tx = VersionedTransaction.deserialize(txBuffer);

// Sign with user's keypair
tx.sign([userKeypair]);

// Send transaction
const connection = new Connection('https://api.mainnet-beta.solana.com');
const signature = await connection.sendTransaction(tx);
```

### Sui Transaction

```typescript
import { SuiClient } from '@mysten/sui/client';
import { Transaction } from '@mysten/sui/transactions';

// After building the transaction...
const txBytes = Uint8Array.from(Buffer.from(transaction.transaction, 'base64'));
const tx = Transaction.from(txBytes);

const suiClient = new SuiClient({ url: 'https://fullnode.mainnet.sui.io:443' });
const result = await suiClient.signAndExecuteTransaction({
  signer: keypair,
  transaction: tx,
});
```

## ERC20 Token Approval

Before swapping ERC20 tokens on EVM chains, you must authorize the contract that pulls them. For every quote type except BLINK that is the Mayan Forwarder (gasless SWIFT orders use a permit, see above), and the two methods below apply as they always have. [`POST /approval`](#get-approval-erc20) answers the same question for any quote type, BLINK included, and is the recommended way for new integrations.

### Method 1: Standard ERC20 Approval (Pre-approve)

Use the standard `approve()` function to grant spending permission. This requires a separate transaction before the swap.

```typescript
import { ethers } from 'ethers';

// Get forwarder address from the API
const forwarderResponse = await fetch('http://localhost:3000/forwarder-address');
const { forwarderAddress } = await forwarderResponse.json();

// ERC20 approve ABI
const ERC20_ABI = ['function approve(address spender, uint256 amount) returns (bool)'];

// Create contract instance
const tokenContract = new ethers.Contract(tokenAddress, ERC20_ABI, wallet);

// Approve the forwarder to spend tokens (use max uint256 for unlimited approval)
const approveTx = await tokenContract.approve(
  forwarderAddress,
  ethers.MaxUint256 // or specific amount
);
await approveTx.wait();

// Now you can build and execute the swap transaction
const buildResponse = await fetch('http://localhost:3000/build', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    quote,
    params: {
      swapperAddress: wallet.address,
      destinationAddress: 'RecipientAddress',
      signerChainId: 8453,
      // No permit needed - already approved
    },
  }),
});
```

### Method 2: EIP-2612 Permit Signature (Gasless Approval)

For tokens that support EIP-2612 (like USDC), you can sign a permit message instead of sending an approval transaction. This saves gas and can be done in a single transaction.

```typescript
// 1. Get permit parameters
const permitResponse = await fetch('http://localhost:3000/permit-params', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    quote,
    walletAddress: wallet.address,
  }),
});
const { permitParams } = await permitResponse.json();

// 2. Sign the permit (EIP-712 typed data)
const signature = await wallet.signTypedData(
  permitParams.domain,
  permitParams.types,
  permitParams.value
);

// 3. Parse signature components
const sig = ethers.Signature.from(signature);
const permit = {
  value: permitParams.value.value,
  deadline: permitParams.value.deadline,
  v: sig.v,
  r: sig.r,
  s: sig.s,
};

// 4. Build transaction with permit
const buildResponse = await fetch('http://localhost:3000/build', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    quote,
    params: {
      swapperAddress: wallet.address,
      destinationAddress: 'RecipientAddress',
      signerChainId: 8453,
      permit, // Include the permit signature
    },
  }),
});
```

### Which Method to Use?

| Method | Pros | Cons |
|--------|------|------|
| **Pre-approve** | Works with all ERC20 tokens | Requires separate transaction (extra gas) |
| **Permit** | Single transaction, saves gas | Only works with EIP-2612 tokens |

**Tip:** Check `quote.fromToken.supportsPermit` to see if the token supports permit signatures.

## Token Address Conventions

| Chain | Native Token Address |
|-------|---------------------|
| All chains | `0x0000000000000000000000000000000000000000` |

For native tokens (SOL, SUI, ETH, etc.), use the zero address. For wrapped versions (WSOL, WETH), use the actual token contract address.

## Examples

See the `examples/` directory for complete examples:

- `examples/evm.ts` - EVM chain examples (SWIFT, MCTP, Fast MCTP, Monochain, Permit)
- `examples/solana.ts` - Solana chain examples
- `examples/sui.ts` - Sui chain examples

Run an example:

```bash
# Start the server first
bun run start

# In another terminal, run an example
bun run examples/evm.ts
```

## Testing

The project includes comprehensive E2E tests covering all supported chains and protocols.

```bash
# Run tests (quote + build only)
bun run test

# Run tests with transaction execution (requires funds)
EXECUTE=true bun run test

# Run specific test
bun run test -- --testNamePattern="Test 1"

# Watch mode
bun run test:watch
```

### Test Coverage

| Category | Tests |
|----------|-------|
| Sui -> Solana | Fast MCTP, Native SUI |
| Sui -> EVM | Fast MCTP to Base, Ethereum |
| Solana -> Sui | Fast MCTP, Native SOL |
| Solana -> EVM | SWIFT, Fast MCTP |
| EVM -> Sui | Fast MCTP (pre-approved, permit) |
| EVM -> Solana | SWIFT, Fast MCTP |
| EVM -> EVM | Cross-chain SWIFT, Fast MCTP |
| Monochain | Solana, Base |
| Permit | SWIFT with ERC20 permit |
| BLINK defaults | On request in version 1, by default in version 2, no BLINK with a payload or memo, price previews refused with `QUOTE_INCOMPLETE` |
| BLINK | EVM (deposit, direct transfer, gasless), Solana (normal, gasless), Sui |
| Approval / refund address | `/approval` per quote type, `refundAddress` rules |
| API version 2 | `/v2` serves the version 1 endpoints except `/forwarder-address`; quotes build on either version |
| Upstream refusals | BLINK with an API key (needs `SWAP_SDK_API_KEY`), the upstream reason of a refused build |

### Test Environment Variables

```bash
# Private keys for transaction execution
SOLANA_KEY=<base58-encoded-private-key>
SUI_KEY=<suiprivkey...>
EVM_KEY=<hex-private-key>

# Enable transaction execution
EXECUTE=true

# Optional: a Mayan API key, for the tests that send one
SWAP_SDK_API_KEY=<mayan-api-key>
```

## Error Handling

All endpoints return consistent error responses:

```json
{
  "success": false,
  "error": "Error message",
  "code": "ERROR_CODE"
}
```

| Error Code | Description |
|------------|-------------|
| `INVALID_REQUEST` | Missing or invalid request parameters |
| `INVALID_SIGNATURE` | Quote signature verification failed |
| `BUILD_FAILED` | Transaction building failed |
| `RATE_LIMITED` | An upstream API asked to slow down (BLINK builds, approvals and permits) — retry shortly |
| `SUBMIT_FAILED` | The gasless order for this quote has already failed — fetch a new quote |
| `QUOTE_INCOMPLETE` | The BLINK quote is a price preview — fetch it again with `destinationAddress` and `swapperAddress` |
| `PAYLOAD_NOT_SUPPORTED` | The request carries a payload or memo and the only route on offer is BLINK, which cannot carry one |
| `INTERNAL_ERROR` | Unexpected server error |

## Architecture

```
src/
├── index.ts          # Entry point, configuration loading
├── server.ts         # Express app, API endpoints
├── types.ts          # TypeScript interfaces
├── builders/
│   ├── index.ts      # Transaction builder router
│   ├── evm.ts        # EVM transaction builder
│   ├── svm.ts        # Solana transaction builder
│   └── sui.ts        # Sui transaction builder
└── utils/
    ├── signature.ts  # Quote signature verification
    ├── hypercore.ts  # Permit utilities (forwarder, Swift, HyperCore)
    ├── approval.ts   # Approval target and BLINK permits, for any quote type
    └── evmProvider.ts # EVM JSON-RPC providers pinned to their chain

tests/
├── setup.ts          # Test setup
├── utils.ts          # Test utilities
└── e2e.test.ts       # End-to-end tests

examples/
├── evm.ts            # EVM examples
├── solana.ts         # Solana examples
└── sui.ts            # Sui examples
```

## Security Considerations

1. **Quote Signatures**: All quotes are cryptographically signed and verified before transaction building
2. **No Private Keys**: The service never handles user private keys; it only returns unsigned transactions
3. **RPC Security**: Use private RPC endpoints in production to prevent rate limiting and improve reliability
4. **Self-Hosting**: For production applications, self-host this service rather than using public endpoints

## Related Resources

- [Mayan Finance](https://mayan.finance) - Cross-chain swap protocol
- [Mayan Swap SDK](https://www.npmjs.com/package/@mayanfinance/swap-sdk) - Official SDK (recommended for direct integration)
- [Mayan Explorer](https://explorer.mayan.finance) - Track cross-chain swaps
- [Mayan Documentation](https://docs.mayan.finance) - Official documentation

## License

MIT
