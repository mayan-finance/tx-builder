import type { Quote, Erc20Permit, ReferrerAddresses, ChainReferrers, ChainName, TokenStandard, QuoteOptions, QuoteParams, Token } from '@mayanfinance/swap-sdk';

// Chain categories for routing
export type ChainCategory = 'evm' | 'svm' | 'sui';

export const EVM_CHAINS: ChainName[] = [
  'ethereum', 'bsc', 'polygon', 'avalanche', 'arbitrum', 
  'optimism', 'base', 'unichain', 'linea', 'sonic', 'hyperevm', 'monad'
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
}

export interface BuildEvmTxParams extends BuildTxBaseParams {
  swapperAddress: string;
  signerChainId: number | string;
  permit?: PermitParams;
  usdcPermitSignature?: string;
  // SWIFT quotes only: source-chain address that receives the refund if the
  // order cannot be completed (defaults to swapperAddress)
  swiftRefundAddress?: string;
}

export interface BuildSvmTxParams extends BuildTxBaseParams {
  swapperAddress: string;
  usdcPermitSignature?: string;
  allowSwapperOffCurve?: boolean;
  forceSkipCctpInstructions?: boolean;
  separateSwapTx?: boolean;
  skipProxyMayanInstructions?: boolean;
  // SWIFT quotes only: source-chain address that receives the refund if the
  // order cannot be completed (defaults to swapperAddress)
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
}

// Gasless EVM: returned for SWIFT gasless orders and HyperCore withdraws alike.
// The client flow is identical for both — it never needs to know which one it is:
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
  submitParams?: SwiftGaslessSubmitParams;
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

export type EvmTransactionResult = EvmTransactionResultNonGasless | EvmTransactionResultGasless;

export interface SvmTransactionResult {
  chainCategory: 'svm';
  quoteType: string;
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
  transaction: string; // serialized Transaction bytes
}

export type TransactionResult = EvmTransactionResult | SvmTransactionResult | SuiTransactionResult;

export interface BuildTransactionResponse {
  success: true;
  transaction: TransactionResult;
}

// Submit Types (POST /submit)

// Accepts the gasless transaction object returned by POST /build, unchanged,
// together with the user's EIP-712 signature over its typedData.
export interface SubmitTransactionRequest {
  transaction: EvmTransactionResultGasless;
  signature: string;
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
}

// Permit Types

// General ERC20 permit request (for token allowance to forwarder)
export interface PermitParamsRequest {
  quote: SignedQuote;
  walletAddress: string;
  deadline?: string; // Unix timestamp, defaults to 1 hour from now
}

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

