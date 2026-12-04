import type { Quote, Erc20Permit, ReferrerAddresses, ChainReferrers, ChainName, TokenStandard, QuoteOptions, QuoteParams, Token, BlinkOrderParamsJson } from '@mayanfinance/swap-sdk';

// Chain categories for routing
export type ChainCategory = 'evm' | 'svm' | 'sui';

export const EVM_CHAINS: ChainName[] = [
  'ethereum', 'bsc', 'polygon', 'avalanche', 'arbitrum', 
  'optimism', 'base', 'unichain', 'linea', 'sonic', 'hyperevm', 'monad',
  'elysium', 'robinhood'
];

export const SVM_CHAINS: ChainName[] = ['solana', 'fogo'];

export const SUI_CHAINS: ChainName[] = ['sui'];

export function getChainCategory(chain: ChainName): ChainCategory {
  if (EVM_CHAINS.includes(chain)) return 'evm';
  if (SVM_CHAINS.includes(chain)) return 'svm';
  if (SUI_CHAINS.includes(chain)) return 'sui';
  // HyperCore withdraws are signed by an EVM wallet (EIP-712 typed data),
  // so they are handled by the EVM builder
  if (chain === 'hypercore') return 'evm';
  throw new Error(`Unsupported chain: ${chain}`);
}

// Quote with signature from user
export interface SignedQuote extends Quote {
  signature: string;
}

// Permit for ERC20 tokens
export interface PermitParams extends Erc20Permit {}

// Request types for building transactions
export interface BuildTxBaseParams {
  destinationAddress: string;
  // Single referrer wallet per network type (legacy) or, when the quote was
  // fetched with the `referrers` option, the same multi-referrer object
  referrerAddresses?: ReferrerAddresses | ChainReferrers;
  customPayload?: string; // hex encoded
  // Source-chain address that receives the refund if the order cannot be
  // completed (defaults to swapperAddress). Honoured by SWIFT and BLINK quotes;
  // other quote types refund to a fixed wallet and reject any other address.
  // A BLINK order is bound to its refund address when the quote is fetched, so
  // pass the same value that was sent to /quote.
  refundAddress?: string;
}

export interface BuildEvmTxParams extends BuildTxBaseParams {
  swapperAddress: string;
  signerChainId: number | string;
  permit?: PermitParams;
  usdcPermitSignature?: string;
  // Older, SWIFT-only spelling of refundAddress - still accepted
  swiftRefundAddress?: string;
  // BLINK quotes only: allow the deposit to be a plain ERC20 transfer (no
  // approval needed) when the order allows it and the swapper is an externally
  // owned account. Off by default: the deposit then goes through the Blink
  // escrow, which works for every wallet type but needs an allowance. Only
  // opt in when the swapper wallet sends the returned transaction itself,
  // unmodified - see EvmTransactionResultNonGasless.directTransfer.
  allowBlinkEvmDirectTransfer?: boolean;
}

export interface BuildSvmTxParams extends BuildTxBaseParams {
  swapperAddress: string;
  usdcPermitSignature?: string;
  allowSwapperOffCurve?: boolean;
  forceSkipCctpInstructions?: boolean;
  separateSwapTx?: boolean;
  skipProxyMayanInstructions?: boolean;
  // Older, SWIFT-only spelling of refundAddress - still accepted
  swiftRefundAddress?: string;
}

// SUI coin input - either by object ID or as a result from prior move call
export type SuiCoinInput =
  | { objectId: string }
  | { result: SuiNestedResult }
  | { result: SuiInputRef };

// Reference to a nested result from a move call: [transactionIndex, resultIndex]
export type SuiNestedResult = {
  $kind: 'NestedResult';
  NestedResult: [number, number];
};

// Reference to a transaction input
export type SuiInputRef = {
  $kind: 'Input';
  Input: number;
  type?: 'object';
};

export interface BuildSuiTxParams extends BuildTxBaseParams {
  swapperAddress: string;
  usdcPermitSignature?: string;
  // Composable transaction options
  inputCoin?: SuiCoinInput;
  whFeeCoin?: SuiCoinInput;
  builtTransaction?: string; // base64 encoded serialized transaction to build upon
}

// API Request body
export interface BuildTransactionRequest {
  quote: SignedQuote;
  params: BuildEvmTxParams | BuildSvmTxParams | BuildSuiTxParams;
}

// Response types

// Non-gasless EVM: transaction calldata for eth_sendRawTransaction
export interface EvmTransactionResultNonGasless {
  chainCategory: 'evm';
  quoteType: string;
  gasless: false;
  transaction: {
    to: string;
    data: string;
    value: string;
    chainId?: number;
  };
  forwarderParams?: {
    method: string;
    params: unknown[];
  };
  // Present (and true) only for a BLINK deposit built as a plain ERC20 transfer
  // (params.allowBlinkEvmDirectTransfer). Blink finds the order in this
  // transaction's own calldata: it must be sent by the swapper wallet as a
  // top-level transaction with `to` and `data` exactly as returned. Wrapped in
  // a batch, a smart-account call or a relayer, the tokens reach the escrow
  // with no order attached and are not refunded automatically.
  directTransfer?: true;
}

// Gasless EVM: returned for SWIFT gasless orders, HyperCore withdraws and BLINK
// gasless orders alike. The client flow is identical for all of them — it never
// needs to know which one it is:
//   1. signature = wallet.signTypedData(typedData.domain, typedData.types, typedData.value)
//   2. POST /submit { transaction, signature }  (the transaction object echoed unchanged)
export interface EvmTransactionResultGasless {
  chainCategory: 'evm';
  quoteType: string;
  gasless: true;
  // The exact (domain, types, value) args for ethers signTypedData()
  typedData: {
    domain: {
      name: string;
      version?: string;
      chainId: number;
      verifyingContract: string;
    };
    types: Record<string, Array<{ name: string; type: string }>>;
    value: Record<string, unknown>;
  };
  // Opaque relay data consumed by POST /submit — clients must echo it back
  // unchanged and should not inspect it. Present or absent depending on the
  // order kind; either way the client flow stays the same.
  submitParams?: SwiftGaslessSubmitParams | BlinkGaslessSubmitParams;
}

// Relay parameters for SWIFT gasless orders (internal detail of /build -> /submit,
// opaque to clients)
export interface SwiftGaslessSubmitParams {
  swiftVersion: string;
  orderHash: string;
  orderParams: unknown;
  permitParams: unknown;
  customPayload: string;
}

// Relay parameters for BLINK gasless orders on any chain (internal detail of
// /build -> /submit, opaque to clients)
export interface BlinkGaslessSubmitParams {
  quoteHash: string;
  // The order params exactly as the quote embeds them; the relayer re-hashes them
  orderParams: BlinkOrderParamsJson;
  // EVM only: the Permit2 order the typed data was built for
  order?: {
    owner: string;
    permit2Nonce: string;
    deadline: string;
    permitSignature?: string;
  };
}

export type EvmTransactionResult = EvmTransactionResultNonGasless | EvmTransactionResultGasless;

export interface SvmTransactionResult {
  chainCategory: 'svm';
  quoteType: string;
  // Present (and true) only for gasless BLINK orders: the fee payer is the
  // Blink sponsor, so the transaction cannot be broadcast by the client. Sign
  // it as the swapper and hand it to POST /submit as { transaction,
  // signedTransaction } instead.
  gasless?: true;
  // Opaque relay data consumed by POST /submit (gasless only)
  submitParams?: BlinkGaslessSubmitParams;
  transaction: string; // base64 encoded serialized transaction
  signers?: string[]; // base58 encoded keypair secrets (for additional signers if any)
  instructions?: SerializedInstruction[]; // deprecated: for backward compatibility
  lookupTables?: string[]; // deprecated: for backward compatibility
  swapMessageV0Params?: {
    messageV0: unknown;
    createTmpTokenAccountIxs: SerializedInstruction[];
    tmpTokenAccountSecretKey: string;
  };
}

export interface SerializedInstruction {
  programId: string;
  keys: Array<{
    pubkey: string;
    isSigner: boolean;
    isWritable: boolean;
  }>;
  data: string; // base64 encoded
}

export interface SuiTransactionResult {
  chainCategory: 'sui';
  quoteType: string;
  // Present (and true) only for gasless BLINK orders: the gas is owned by the
  // Blink sponsor, so the transaction cannot be executed by the client. Sign
  // it as the swapper and hand it to POST /submit as { transaction, signature }.
  gasless?: true;
  // Opaque relay data consumed by POST /submit (gasless only)
  submitParams?: BlinkGaslessSubmitParams;
  transaction: string; // serialized Transaction bytes
}

export type TransactionResult = EvmTransactionResult | SvmTransactionResult | SuiTransactionResult;

export interface BuildTransactionResponse {
  success: true;
  transaction: TransactionResult;
}

// Submit Types (POST /submit)

// Accepts the gasless transaction object returned by POST /build, unchanged,
// together with what the user signed:
//   EVM    - `signature`: the EIP-712 signature over transaction.typedData
//   Sui    - `signature`: the signature from signTransaction over transaction.transaction
//   Solana - `signedTransaction`: transaction.transaction signed by the swapper, base64
export interface SubmitTransactionRequest {
  transaction: EvmTransactionResultGasless | SvmTransactionResult | SuiTransactionResult;
  signature?: string;
  signedTransaction?: string;
}

export interface SubmitTransactionResponse {
  success: true;
  // Track the order on the Mayan explorer with this id
  orderId: string;
}

export interface ErrorResponse {
  success: false;
  error: string;
  code: string;
}

// Configuration
export interface ServerConfig {
  port: number;
  metricsPort: number;
  expectedSignerAddress: string;
  solanaRpcUrl: string;
  fogoRpcUrl: string;
  suiRpcUrl: string;
  // When set, Sui traffic uses gRPC (recommended — Mysten is deprecating
  // JSON-RPC); otherwise suiRpcUrl is used with the JSON-RPC client
  suiGrpcUrl?: string;
  // EVM RPC URLs by chain ID
  evmRpcUrls: Record<number, string>;
  // Operator switch for BLINK quotes: set to false to stop offering and
  // building them (defaults to enabled)
  blinkEnabled?: boolean;
}

// Permit Types

// General ERC20 permit request (for token allowance to forwarder)
export interface PermitParamsRequest {
  quote: SignedQuote;
  walletAddress: string;
  deadline?: string; // Unix timestamp, defaults to 1 hour from now
  // BLINK quotes only: must match the value sent to POST /build
  allowBlinkEvmDirectTransfer?: boolean;
}

// Approval request: what the wallet must approve before swapping this quote
export interface ApprovalRequest {
  quote: SignedQuote;
  walletAddress: string;
  // Must match the value sent to POST /build so both describe the same deposit
  allowBlinkEvmDirectTransfer?: boolean;
}

// The swap spends no ERC20 allowance (native input, non-EVM source, HyperCore
// withdraw, or a BLINK deposit sent as a direct transfer)
export interface ApprovalNotRequiredResponse {
  success: true;
  required: false;
}

export interface ApprovalRequiredResponse {
  success: true;
  required: true;
  // The input token
  token: string;
  // The contract to approve - it depends on the route, never assume the forwarder
  spender: string;
  // The allowance the swap spends
  amount: string;
  // What an approve transaction should grant: `amount`, or unlimited when the
  // spender is Permit2 (gasless BLINK)
  approveAmount: string;
  // Whether the wallet's current allowance already covers the swap
  allowanceEnough: boolean;
  // Ready-to-send approve transactions (usually one; send in order). Empty when
  // allowanceEnough is true.
  transactions: Array<{ to: string; data: string; value: string; chainId: number }>;
}

export type ApprovalResponse = ApprovalRequiredResponse | ApprovalNotRequiredResponse;

// HyperCore-specific permit request (for USDC deposit on Arbitrum)
export interface HyperCorePermitParamsRequest {
  quote: SignedQuote;
  userArbitrumAddress: string;
}

export interface PermitTypedDataDomain {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: string;
}

export interface PermitTypedDataValue {
  owner: string;
  spender: string;
  value: string;
  nonce: string;
  deadline: string;
}

export const PermitTypes = {
  Permit: [
    { name: 'owner', type: 'address' },
    { name: 'spender', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
} as const;

// Permit is needed for this quote — typed data ready for signTypedData()
export interface PermitParamsRequiredResponse {
  success: true;
  required: true;
  permitParams: {
    domain: PermitTypedDataDomain;
    types: typeof PermitTypes;
    value: PermitTypedDataValue;
  };
}

// No permit needed for this quote (native gas token input or HyperCore withdraw)
export interface PermitParamsNotRequiredResponse {
  success: true;
  required: false;
}

export type PermitParamsResponse = PermitParamsRequiredResponse | PermitParamsNotRequiredResponse;

// HyperCore uses the same response format (always with permitParams)
export type HyperCorePermitParamsResponse = PermitParamsRequiredResponse;

// Fetch Quote Types

// Solana instruction info accepted by POST /quote (mirrors SDK's InstructionInfo)
export interface SolanaKeyInfo {
  pubkey: string;
  isSigner: boolean;
  isWritable: boolean;
}

export interface InstructionInfo {
  programId: string;
  accounts: SolanaKeyInfo[];
  data: string; // base64-encoded
}

export interface ExtraInstructionsOption {
  instructions: InstructionInfo[];
  lookupTables?: string[];
}

export interface SolanaBridgeOptionsRequest {
  forceSkipCctpInstructions?: boolean;
  skipProxyMayanInstructions?: boolean;
  customPayload?: string; // hex-encoded bytes
}

// Flat request combining QuoteParams and QuoteOptions
// Used for both GET /quote (query params) and POST /quote (JSON body).
// extraInstructions and solanaBridgeOptions are POST-only.
export interface FetchQuoteRequest {
  // Required params
  fromToken: string;
  fromChain: ChainName;
  toToken: string;
  toChain: ChainName;
  slippageBps: 'auto' | number;

  // Amount - one of these is required (amountIn64 preferred)
  amount?: number;
  amountIn64?: string;

  // Optional params
  gasDrop?: number;
  referrer?: string;
  referrerBps?: number;
  // Recipient on the destination chain and the wallet that signs the swap. A
  // BLINK order is bound to both: without them a BLINK quote is a price preview
  // that /build refuses.
  destinationAddress?: string;
  swapperAddress?: string;
  // Source-chain address that receives refunds (defaults to swapperAddress).
  // A BLINK order is bound to it as well.
  refundAddress?: string;

  // Optional quote options
  wormhole?: boolean;
  swift?: boolean;
  mctp?: boolean;
  shuttle?: boolean;
  fastMctp?: boolean;
  gasless?: boolean;
  onlyDirect?: boolean;
  fullList?: boolean;
  guaranteedOutput?: boolean;
  payload?: string;
  monoChain?: boolean;
  // BLINK (inventory-backed) quotes. Version 1 (/quote) offers them only when
  // this is true; version 2 (/v2/quote) offers them unless it is false, as the
  // SDK does.
  blink?: boolean;
  memoHex?: string;
  // Mayan Payment Service: request a deposit address instead of a swap tx
  mpsDeposit?: boolean;
  mpsUserId?: string;

  // POST-only options (cannot be expressed in a query string)
  extraInstructions?: ExtraInstructionsOption;
  solanaBridgeOptions?: SolanaBridgeOptionsRequest;
  // Split the referrer fee between multiple wallets; mutually exclusive with
  // the referrer/referrerBps params
  referrers?: ChainReferrers;
}

export interface FetchQuoteResponse {
  success: true;
  quotes: Quote[];
}

// Fetch Tokens Types

export const VALID_TOKEN_STANDARDS: readonly TokenStandard[] = [
  'native', 'erc20', 'spl', 'spl2022', 'suicoin', 'hypertoken',
] as const;

// Filters accepted by GET /tokens (single-chain list)
export interface FetchTokensRequest {
  chain: ChainName;
  nonPortal?: boolean;
  tokenStandards?: TokenStandard[];
}

export interface FetchTokensResponse {
  success: true;
  tokens: Token[];
}

// Filters accepted by GET /tokens/all (every chain, grouped by chain)
export interface FetchAllTokensRequest {
  tokenStandards?: TokenStandard[];
}

export interface FetchAllTokensResponse {
  success: true;
  tokens: { [chain: string]: Token[] };
}

export type { Quote, QuoteParams, QuoteOptions, Token, TokenStandard, ChainReferrers, ReferrerAddresses };

