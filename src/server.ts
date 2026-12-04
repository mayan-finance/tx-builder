import express, { type Request, type Response, type NextFunction } from 'express';
import { Connection } from '@solana/web3.js';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { JsonRpcProvider, ZeroAddress } from 'ethers';
import {fetchQuote, fetchTokenList, fetchAllTokenList, submitSwiftEvmSwap, submitHyperCoreWithdraw, submitBlinkGaslessOrder, hasBlinkQuoteHash, getQuoteRefundAddress, getEvmChainIdByName, type Quote, type QuoteParams, type QuoteOptions, type ChainName, type TokenStandard, type SwiftEvmGasLessParams, type HyperCoreWithdrawCircleTypedData, type BlinkGaslessOrderRequest, addresses} from '@mayanfinance/swap-sdk';
import { verifyQuoteSignature } from './utils/signature';
import { buildTransaction, type BuilderConnections } from './builders';
import { getPermitParams, getHyperCorePermitParams } from './utils/hypercore';
import { getApproval, getBlinkPermitParams } from './utils/approval';
import { createEvmProviderResolver } from './utils/evmProvider';
import { upstreamRejection, errorMessage } from './utils/upstream';
import { withBlinkApiKey } from './utils/blinkApiKey';
import { metricsMiddleware, getMetrics } from './middleware/apiKey';
import type {
  SignedQuote,
  BuildTransactionRequest,
  BuildTransactionResponse,
  ErrorResponse,
  ServerConfig,
  BuildEvmTxParams,
  BuildSvmTxParams,
  BuildSuiTxParams,
  PermitParamsRequest,
  PermitParamsResponse,
  ApprovalRequest,
  ApprovalResponse,
  SwiftGaslessSubmitParams,
  BlinkGaslessSubmitParams,
  HyperCorePermitParamsRequest,
  HyperCorePermitParamsResponse,
  FetchQuoteRequest,
  FetchQuoteResponse,
  FetchTokensResponse,
  FetchAllTokensResponse,
  SubmitTransactionRequest,
  SubmitTransactionResponse,
} from './types';
import { getChainCategory, VALID_TOKEN_STANDARDS } from './types';

// Error codes
const ERROR_CODES = {
  INVALID_REQUEST: 'INVALID_REQUEST',
  INVALID_SIGNATURE: 'INVALID_SIGNATURE',
  BUILD_FAILED: 'BUILD_FAILED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  SUBMIT_FAILED: 'SUBMIT_FAILED',
  QUOTE_INCOMPLETE: 'QUOTE_INCOMPLETE',
  PAYLOAD_NOT_SUPPORTED: 'PAYLOAD_NOT_SUPPORTED',
} as const;

// The unversioned paths are version 1 of the API. Version 2 is served under
// this prefix by the same handlers, which read apiVersion() where the two
// versions differ.
const V2_PREFIX = '/v2';

// The paths of an endpoint that both API versions serve
function inBothVersions(path: string): string[] {
  return [path, `${V2_PREFIX}${path}`];
}

// Express matches paths case-insensitively, so /V2/quote is version 2 as well
function apiVersion(req: Request): 1 | 2 {
  return req.path.toLowerCase().startsWith(`${V2_PREFIX}/`) ? 2 : 1;
}

/**
 * Recursively convert BigInt values to strings for JSON serialization
 */
function serializeBigInts(obj: unknown): unknown {
  if (obj === null || obj === undefined) {
    return obj;
  }
  if (typeof obj === 'bigint') {
    return obj.toString();
  }
  if (Array.isArray(obj)) {
    return obj.map(serializeBigInts);
  }
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = serializeBigInts(value);
    }
    return result;
  }
  return obj;
}

// The answer to a failed build, approval or permit lookup
function sendBuildError(error: unknown, res: Response<ErrorResponse>, logPrefix: string) {
  console.error(`${logPrefix}:`, error);
  // Blink's keyless budget is per IP, and it answers gRPC code 8 when it is
  // spent: that is a retry-later, not a failed build.
  const rejection = upstreamRejection(error);
  if (rejection?.code === 8) {
    return res.status(429).json({
      success: false,
      error: typeof rejection.message === 'string' ? rejection.message : 'Rate limited upstream, retry shortly',
      code: ERROR_CODES.RATE_LIMITED,
    });
  }
  return res.status(500).json({
    success: false,
    error: errorMessage(error),
    code: ERROR_CODES.BUILD_FAILED,
  });
}

export function createServer(config: ServerConfig) {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // CORS middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Apply metrics middleware
  app.use(metricsMiddleware());

  // Initialize connections. For Sui, prefer gRPC (Mysten is deprecating
  // JSON-RPC); the v2 JSON-RPC client is kept as a fallback so deployments
  // that only configure SUI_RPC_URL keep working unchanged.
  // EVM providers are pinned to their chain, so the SDK's per-build network
  // check costs no RPC call
  const resolveEvmProvider = createEvmProviderResolver(config.evmRpcUrls);

  const connections: BuilderConnections = {
    solana: new Connection(config.solanaRpcUrl, 'confirmed'),
    fogo: new Connection(config.fogoRpcUrl, 'confirmed'),
    sui: config.suiGrpcUrl
      ? new SuiGrpcClient({ network: 'mainnet', baseUrl: config.suiGrpcUrl })
      : new SuiJsonRpcClient({ network: 'mainnet', url: config.suiRpcUrl }),
    evm: resolveEvmProvider,
  };

  // Get EVM provider by chain ID, for endpoints that always read the chain
  const getEvmProvider = (chainId: number): JsonRpcProvider => {
    if (!config.evmRpcUrls[chainId]) {
      throw new Error(`No RPC URL configured for chain ID ${chainId}`);
    }
    return resolveEvmProvider(chainId);
  };

  // Health check
  app.get(inBothVersions('/health'), (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Get forwarder address for ERC20 approvals. Version 1 only: the forwarder is
  // not the spender of every quote type, which POST /approval answers per quote
  app.get('/forwarder-address', (_req: Request, res: Response) => {
    res.json({
      success: true,
      forwarderAddress: addresses.MAYAN_FORWARDER_CONTRACT,
      description: 'Mayan Forwarder contract address. Approve this address to spend your ERC20 tokens before swapping.',
    });
  });

  // Fetch token list for a single chain
  // Wraps SDK fetchTokenList(chain, nonPortal?, tokenStandards?, apiKey?)
  app.get(inBothVersions('/tokens'), async (req: Request, res: Response<FetchTokensResponse | ErrorResponse>) => {
    try {
      const chain = req.query.chain as ChainName | undefined;
      if (!chain) {
        return res.status(400).json({
          success: false,
          error: 'Missing required query param: chain',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const standardsError = parseTokenStandards(req.query.tokenStandards);
      if ('error' in standardsError) {
        return res.status(400).json({
          success: false,
          error: standardsError.error,
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const nonPortal = req.query.nonPortal !== undefined
        ? req.query.nonPortal === 'true'
        : undefined;

      const apiKey = req.headers['x-api-key'] as string | undefined;
      const tokens = await fetchTokenList(chain, nonPortal, standardsError.value, apiKey);

      return res.json({ success: true, tokens });
    } catch (error) {
      return handleSdkError(error, res, 'Fetch tokens error');
    }
  });

  // Fetch token list across every chain, keyed by chain name
  // Wraps SDK fetchAllTokenList(tokenStandards?, apiKey?)
  app.get(inBothVersions('/tokens/all'), async (req: Request, res: Response<FetchAllTokensResponse | ErrorResponse>) => {
    try {
      const standardsError = parseTokenStandards(req.query.tokenStandards);
      if ('error' in standardsError) {
        return res.status(400).json({
          success: false,
          error: standardsError.error,
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const apiKey = req.headers['x-api-key'] as string | undefined;
      const tokens = await fetchAllTokenList(standardsError.value, apiKey);

      return res.json({ success: true, tokens });
    } catch (error) {
      return handleSdkError(error, res, 'Fetch all tokens error');
    }
  });

  function handleSdkError(
    error: unknown,
    res: Response<ErrorResponse>,
    logPrefix: string,
  ) {
    console.error(`${logPrefix}:`, error);

    const sdkError = error as { code?: string | number; message?: string; msg?: string; data?: unknown };
    const sdkMessage = sdkError.message || sdkError.msg || 'Unknown error';
    if (sdkError.code !== undefined) {
      return res.status(400).json({
        success: false,
        error: sdkMessage,
        code: String(sdkError.code),
        ...(sdkError.data !== undefined && { data: sdkError.data }),
      });
    }

    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      code: ERROR_CODES.INTERNAL_ERROR,
    });
  }

  // Fetch quote endpoint (GET — query params only, no extraInstructions support)
  app.get(inBothVersions('/quote'), async (req: Request, res: Response<FetchQuoteResponse | ErrorResponse>) => {
    const query = req.query;

    // extraInstructions / solanaBridgeOptions / referrers cannot be expressed
    // as query params. Reject up-front with a clear pointer to POST /quote,
    // since callers might try to pass them as JSON strings.
    if (query.extraInstructions !== undefined || query.solanaBridgeOptions !== undefined || query.referrers !== undefined) {
      return res.status(400).json({
        success: false,
        error: 'extraInstructions, solanaBridgeOptions and referrers are not supported on GET /quote — they require structured JSON. Use POST /quote with a JSON body instead.',
        code: ERROR_CODES.INVALID_REQUEST,
      });
    }

    const body: FetchQuoteRequest = {
      fromToken: query.fromToken as string,
      fromChain: query.fromChain as FetchQuoteRequest['fromChain'],
      toToken: query.toToken as string,
      toChain: query.toChain as FetchQuoteRequest['toChain'],
      slippageBps: query.slippageBps === 'auto' ? 'auto' : Number(query.slippageBps),
      amount: query.amount !== undefined ? Number(query.amount) : undefined,
      amountIn64: query.amountIn64 as string | undefined,
      gasDrop: query.gasDrop !== undefined ? Number(query.gasDrop) : undefined,
      referrer: query.referrer as string | undefined,
      referrerBps: query.referrerBps !== undefined ? Number(query.referrerBps) : undefined,
      destinationAddress: query.destinationAddress as string | undefined,
      swapperAddress: query.swapperAddress as string | undefined,
      refundAddress: query.refundAddress as string | undefined,
      wormhole: query.wormhole !== undefined ? query.wormhole === 'true' : undefined,
      swift: query.swift !== undefined ? query.swift === 'true' : undefined,
      mctp: query.mctp !== undefined ? query.mctp === 'true' : undefined,
      shuttle: query.shuttle !== undefined ? query.shuttle === 'true' : undefined,
      fastMctp: query.fastMctp !== undefined ? query.fastMctp === 'true' : undefined,
      gasless: query.gasless !== undefined ? query.gasless === 'true' : undefined,
      onlyDirect: query.onlyDirect !== undefined ? query.onlyDirect === 'true' : undefined,
      fullList: query.fullList !== undefined ? query.fullList === 'true' : undefined,
      guaranteedOutput: query.guaranteedOutput !== undefined ? query.guaranteedOutput === 'true' : undefined,
      payload: query.payload as string | undefined,
      monoChain: query.monoChain !== undefined ? query.monoChain === 'true' : undefined,
      blink: query.blink !== undefined ? query.blink === 'true' : undefined,
      memoHex: query.memoHex as string | undefined,
      mpsDeposit: query.mpsDeposit !== undefined ? query.mpsDeposit === 'true' : undefined,
      mpsUserId: query.mpsUserId as string | undefined,
    };

    return handleFetchQuote(body, req, res);
  });

  // Fetch quote endpoint (POST — JSON body, supports extraInstructions and solanaBridgeOptions)
  app.post(inBothVersions('/quote'), async (req: Request, res: Response<FetchQuoteResponse | ErrorResponse>) => {
    const body = (req.body ?? {}) as FetchQuoteRequest;
    return handleFetchQuote(body, req, res);
  });

  async function handleFetchQuote(
    body: FetchQuoteRequest,
    req: Request,
    res: Response<FetchQuoteResponse | ErrorResponse>,
  ) {
    try {
      // Validate required fields
      const validationError = validateQuoteRequest(body);
      if (validationError) {
        return res.status(400).json({
          success: false,
          error: validationError,
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      // Build QuoteParams from flat request
      const quoteParams: QuoteParams = {
        fromToken: body.fromToken,
        fromChain: body.fromChain,
        toToken: body.toToken,
        toChain: body.toChain,
        slippageBps: body.slippageBps,
      };

      // Add amount (prefer amountIn64)
      if (body.amountIn64) {
        quoteParams.amountIn64 = body.amountIn64;
      } else if (body.amount !== undefined) {
        quoteParams.amount = body.amount;
      }

      // Add optional params
      if (body.gasDrop !== undefined) quoteParams.gasDrop = body.gasDrop;
      if (body.referrer) quoteParams.referrer = body.referrer;
      if (body.referrerBps !== undefined) quoteParams.referrerBps = body.referrerBps;
      if (body.destinationAddress) quoteParams.destinationAddress = body.destinationAddress;
      if (body.swapperAddress) quoteParams.swapperAddress = body.swapperAddress;
      if (body.refundAddress) quoteParams.refundAddress = body.refundAddress;

      // Build QuoteOptions from flat request
      const quoteOptions: QuoteOptions = {
        apiKey: req.headers['x-api-key'] as string | undefined,
      };
      if (body.wormhole !== undefined) quoteOptions.wormhole = body.wormhole;
      if (body.swift !== undefined) quoteOptions.swift = body.swift;
      if (body.mctp !== undefined) quoteOptions.mctp = body.mctp;
      if (body.shuttle !== undefined) quoteOptions.shuttle = body.shuttle;
      if (body.fastMctp !== undefined) quoteOptions.fastMctp = body.fastMctp;
      if (body.gasless !== undefined) quoteOptions.gasless = body.gasless;
      if (body.onlyDirect !== undefined) quoteOptions.onlyDirect = body.onlyDirect;
      if (body.fullList !== undefined) quoteOptions.fullList = body.fullList;
      if (body.guaranteedOutput !== undefined) quoteOptions.guaranteedOutput = body.guaranteedOutput;
      if (body.payload) quoteOptions.payload = body.payload;
      if (body.monoChain !== undefined) quoteOptions.monoChain = body.monoChain;
      // BLINK is offered by default from version 2 on, as in the SDK. Version 1
      // clients predate it, so they get it only when they ask for it.
      const blinkRequested = apiVersion(req) === 1 ? body.blink === true : body.blink !== false;
      quoteOptions.blink = blinkRequested && config.blinkEnabled !== false;
      if (body.memoHex) quoteOptions.memoHex = body.memoHex;
      if (body.mpsDeposit !== undefined) quoteOptions.mpsDeposit = body.mpsDeposit;
      if (body.mpsUserId) quoteOptions.mpsUserId = body.mpsUserId;

      // POST-only options
      if (body.referrers) {
        quoteOptions.referrers = body.referrers;
      }
      if (body.extraInstructions) {
        quoteOptions.extraInstructions = body.extraInstructions;
      }
      if (body.solanaBridgeOptions) {
        const { customPayload, ...rest } = body.solanaBridgeOptions;
        quoteOptions.solanaBridgeOptions = {
          ...rest,
          // SDK accepts Buffer | Uint8Array; convert from hex string for wire transport
          customPayload: customPayload ? Buffer.from(customPayload, 'hex') : undefined,
        };
      }

      // Fetch quotes. A BLINK quote fetched without destinationAddress and
      // swapperAddress carries no order: it is returned as is, for clients that
      // show prices before the wallets are known, and /build refuses it.
      const fetched = await fetchQuote(quoteParams, quoteOptions);

      // Which routes can serve a request is the price API's call. A BLINK
      // order carries no payload or memo though, so a BLINK quote returned
      // for a request that has one is of no use to the client.
      const quotes = carriesPayload(body) ? fetched.filter((quote) => quote.type !== 'BLINK') : fetched;
      if (quotes.length === 0 && fetched.length > 0) {
        return res.status(400).json({
          success: false,
          error: 'A payload or memo is not supported on this route right now: the only route available is BLINK, and a BLINK order cannot carry one',
          code: ERROR_CODES.PAYLOAD_NOT_SUPPORTED,
        });
      }

      return res.json({
        success: true,
        quotes: serializeBigInts(quotes) as Quote[],
      });
    } catch (error) {
      console.error('Fetch quote error:', error);

      // Handle SDK errors which have { code, message, data? } format
      const sdkError = error as { code?: string | number; message?: string; msg?: string; data?: unknown };
      const sdkErrorMessage = sdkError.message || sdkError.msg || 'Unknown error';
      if (sdkError.code !== undefined) {
        return res.status(400).json({
          success: false,
          error: sdkErrorMessage,
          code: String(sdkError.code),
          ...(sdkError.data !== undefined && { data: sdkError.data }),
        });
      }

      // Handle standard Error objects
      const message = error instanceof Error ? error.message : 'Unknown error';
      return res.status(500).json({
        success: false,
        error: message,
        code: ERROR_CODES.INTERNAL_ERROR,
      });
    }
  }

  // Build transaction endpoint
  app.post(inBothVersions('/build'), async (req: Request, res: Response<BuildTransactionResponse | ErrorResponse>) => {
    try {
      const body = req.body as BuildTransactionRequest;

      // Validate request structure
      const validationError = validateRequest(body);
      if (validationError) {
        return res.status(400).json({
          success: false,
          error: validationError,
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const quote = body.quote;

      // Verify quote signature
      if (!verifyQuoteSignature(quote, config.expectedSignerAddress)) {
        return res.status(401).json({
          success: false,
          error: 'Invalid signature for quote',
          code: ERROR_CODES.INVALID_SIGNATURE,
        });
      }

      // The operator switch also stops BLINK quotes fetched earlier or elsewhere
      if (quote.type === 'BLINK' && config.blinkEnabled === false) {
        return res.status(400).json({
          success: false,
          error: 'BLINK quotes are disabled on this server — fetch a new quote',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      // A quote fetched to show a price is not always one that can be built
      const incompleteError = incompleteBlinkQuoteError(quote);
      if (incompleteError) {
        return res.status(400).json({
          success: false,
          error: incompleteError,
          code: ERROR_CODES.QUOTE_INCOMPLETE,
        });
      }

      // Validate that params match the chain category
      const paramsError = validateParamsForChain(quote, body.params);
      if (paramsError) {
        return res.status(400).json({
          success: false,
          error: paramsError,
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      // Build transaction
      const transaction = await withBlinkApiKey(
        quote,
        req.headers['x-api-key'] as string | undefined,
        (apiKey) => buildTransaction(quote as Quote, body.params, connections, apiKey)
      );

      return res.json({
        success: true,
        transaction: serializeBigInts(transaction) as typeof transaction,
      });
    } catch (error) {
      return sendBuildError(error, res, 'Build transaction error');
    }
  });

  // Submit endpoint: relay a signed gasless build result to the Mayan relayer.
  // Accepts the gasless transaction object from POST /build, unchanged, plus
  // what the user signed: the EIP-712 signature over its typedData (EVM), the
  // transaction signature (Sui) or the signed transaction (Solana). The order
  // kind (SWIFT gasless order, HyperCore withdraw, BLINK gasless order) is
  // detected internally - clients use the exact same flow for all of them and
  // get back an orderId.
  app.post(inBothVersions('/submit'), async (req: Request, res: Response<SubmitTransactionResponse | ErrorResponse>) => {
    try {
      const body = req.body as SubmitTransactionRequest;

      if (!body?.transaction) {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: transaction (the transaction object returned by POST /build)',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const transaction = body.transaction;
      const apiKey = req.headers['x-api-key'] as string | undefined;

      // Gasless BLINK order from Solana or Sui: the user signs the sponsored
      // transaction itself rather than typed data
      if (transaction.chainCategory === 'svm' || transaction.chainCategory === 'sui') {
        const submitParams = transaction.submitParams;
        if (!transaction.gasless || !transaction.transaction || !submitParams?.quoteHash || !submitParams.orderParams) {
          return res.status(400).json({
            success: false,
            error: 'Unsupported transaction: expected a gasless transaction object from POST /build, echoed unchanged',
            code: ERROR_CODES.INVALID_REQUEST,
          });
        }

        let signed: { svm: { txBase64: string } } | { sui: { txBase64: string; signature: string } };
        if (transaction.chainCategory === 'svm') {
          if (!body.signedTransaction) {
            return res.status(400).json({
              success: false,
              error: 'Missing required field: signedTransaction (transaction.transaction signed by the swapper, base64)',
              code: ERROR_CODES.INVALID_REQUEST,
            });
          }
          signed = { svm: { txBase64: body.signedTransaction } };
        } else {
          if (!body.signature) {
            return res.status(400).json({
              success: false,
              error: 'Missing required field: signature',
              code: ERROR_CODES.INVALID_REQUEST,
            });
          }
          signed = { sui: { txBase64: transaction.transaction, signature: body.signature } };
        }

        const submission = await submitBlinkGaslessOrder(
          { quoteHash: submitParams.quoteHash, orderParams: submitParams.orderParams, ...signed },
          apiKey
        );
        const failure = blinkSubmissionFailure(submission);
        if (failure) {
          return res.status(400).json({ success: false, error: failure, code: ERROR_CODES.SUBMIT_FAILED });
        }
        return res.json({ success: true, orderId: blinkOrderId(submitParams.quoteHash) });
      }

      if (!body.signature) {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: signature',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const typedData = transaction.typedData;
      if (!typedData?.domain || !typedData?.types || !typedData?.value) {
        return res.status(400).json({
          success: false,
          error: 'transaction.typedData must contain domain, types and value',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      // HyperCore withdraw: relayer needs the signed Hyperliquid action
      if (typedData.types['HyperliquidTransaction:SendToEvmWithData']) {
        const orderId = await submitHyperCoreWithdraw(
          typedData.value as HyperCoreWithdrawCircleTypedData['value'],
          body.signature,
          apiKey
        );
        return res.json({ success: true, orderId });
      }

      // SWIFT gasless order: relayer needs the full gasless params
      if (typedData.types['CreateOrder']) {
        const submitParams = transaction.submitParams as SwiftGaslessSubmitParams | undefined;
        if (!submitParams?.orderHash || !submitParams.orderParams || !submitParams.swiftVersion) {
          return res.status(400).json({
            success: false,
            error: 'Missing or incomplete transaction.submitParams - echo the transaction object from POST /build unchanged',
            code: ERROR_CODES.INVALID_REQUEST,
          });
        }

        const gaslessParams = {
          swiftVersion: submitParams.swiftVersion,
          permitParams: submitParams.permitParams ?? null,
          orderHash: submitParams.orderHash,
          orderParams: submitParams.orderParams,
          customPayload: submitParams.customPayload,
          orderTypedData: {
            domain: typedData.domain,
            types: typedData.types,
            value: typedData.value,
          },
        } as unknown as SwiftEvmGasLessParams;

        await submitSwiftEvmSwap(gaslessParams, body.signature, apiKey);
        return res.json({ success: true, orderId: submitParams.orderHash });
      }

      // BLINK gasless order: the signature is a Permit2 transfer bound to the
      // quote hash, relayed with the order it was built for
      if (typedData.types['PermitWitnessTransferFrom']) {
        const submitParams = transaction.submitParams as BlinkGaslessSubmitParams | undefined;
        const order = submitParams?.order;
        if (!submitParams?.quoteHash || !submitParams.orderParams || !order?.owner || !order.permit2Nonce || !order.deadline) {
          return res.status(400).json({
            success: false,
            error: 'Missing or incomplete transaction.submitParams - echo the transaction object from POST /build unchanged',
            code: ERROR_CODES.INVALID_REQUEST,
          });
        }

        const request: BlinkGaslessOrderRequest = {
          quoteHash: submitParams.quoteHash,
          orderParams: submitParams.orderParams,
          evm: {
            owner: order.owner,
            permit2Nonce: order.permit2Nonce,
            deadline: order.deadline,
            signature: body.signature,
            ...(order.permitSignature ? { permitSignature: order.permitSignature } : {}),
          },
        };
        const submission = await submitBlinkGaslessOrder(request, apiKey);
        const failure = blinkSubmissionFailure(submission);
        if (failure) {
          return res.status(400).json({ success: false, error: failure, code: ERROR_CODES.SUBMIT_FAILED });
        }
        return res.json({ success: true, orderId: blinkOrderId(submitParams.quoteHash) });
      }

      return res.status(400).json({
        success: false,
        error: 'Unsupported transaction: expected a gasless transaction object from POST /build',
        code: ERROR_CODES.INVALID_REQUEST,
      });
    } catch (error) {
      return handleSdkError(error, res, 'Submit error');
    }
  });

  // General permit params endpoint (for ERC20 token allowance)
  app.post(inBothVersions('/permit-params'), async (req: Request, res: Response<PermitParamsResponse | ErrorResponse>) => {
    try {
      const body = req.body as PermitParamsRequest;

      // Validate request
      if (!body.quote) {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: quote',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      if (!body.walletAddress) {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: walletAddress',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const quote = body.quote;

      // Verify quote signature
      if (!verifyQuoteSignature(quote, config.expectedSignerAddress)) {
        return res.status(401).json({
          success: false,
          error: 'Invalid signature for quote',
          code: ERROR_CODES.INVALID_SIGNATURE,
        });
      }

      // No permit needed: native gas token inputs and HyperCore withdraws
      // involve no ERC20 allowance
      if (quote.fromChain === 'hypercore' || quote.fromToken.contract?.toLowerCase() === ZeroAddress) {
        return res.json({
          success: true,
          required: false,
        });
      }

      // Get chain ID from token
      const chainId = quote.fromToken.chainId;
      if (!chainId) {
        return res.status(400).json({
          success: false,
          error: 'Quote fromToken does not have chainId',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      // Get provider for the chain
      const provider = getEvmProvider(chainId);

      // Default deadline to 1 hour from now
      const deadline = body.deadline || String(Math.floor(Date.now() / 1000) + 3600);

      // BLINK deposits are not pulled by the forwarder: the SDK picks the
      // spender (Blink's router, or Permit2 for gasless orders)
      if (quote.type === 'BLINK') {
        const incompleteError = incompleteBlinkQuoteError(quote);
        if (incompleteError) {
          return res.status(400).json({
            success: false,
            error: incompleteError,
            code: ERROR_CODES.QUOTE_INCOMPLETE,
          });
        }
        return res.json(await withBlinkApiKey(
          quote,
          req.headers['x-api-key'] as string | undefined,
          (apiKey) => getBlinkPermitParams(
            quote as Quote,
            body.walletAddress,
            deadline,
            provider,
            body.allowBlinkEvmDirectTransfer === true,
            apiKey
          )
        ));
      }

      // Get permit params
      const permitParams = await getPermitParams(
        quote as Quote,
        body.walletAddress,
        deadline,
        provider
      );

      return res.json({
        success: true,
        required: true,
        permitParams,
      });
    } catch (error) {
      return sendBuildError(error, res, 'Permit params error');
    }
  });

  // Approval endpoint: what the wallet must approve before swapping the quote.
  // The contract that pulls the input token depends on the route (Mayan
  // forwarder, gasless Swift contract, Blink escrow/router, Permit2), so
  // clients ask here instead of assuming the forwarder.
  app.post(inBothVersions('/approval'), async (req: Request, res: Response<ApprovalResponse | ErrorResponse>) => {
    try {
      const body = req.body as ApprovalRequest;

      if (!body.quote) {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: quote',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      if (!body.walletAddress) {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: walletAddress',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const quote = body.quote;

      if (!verifyQuoteSignature(quote, config.expectedSignerAddress)) {
        return res.status(401).json({
          success: false,
          error: 'Invalid signature for quote',
          code: ERROR_CODES.INVALID_SIGNATURE,
        });
      }

      // Only ERC20 inputs on EVM chains spend an allowance
      if (
        getChainCategory(quote.fromChain) !== 'evm' ||
        quote.fromChain === 'hypercore' ||
        quote.fromToken.contract?.toLowerCase() === ZeroAddress
      ) {
        return res.json({ success: true, required: false });
      }

      const incompleteError = incompleteBlinkQuoteError(quote);
      if (incompleteError) {
        return res.status(400).json({
          success: false,
          error: incompleteError,
          code: ERROR_CODES.QUOTE_INCOMPLETE,
        });
      }

      const provider = getEvmProvider(getEvmChainIdByName(quote.fromChain));
      return res.json(await withBlinkApiKey(
        quote,
        req.headers['x-api-key'] as string | undefined,
        (apiKey) => getApproval(
          quote as Quote,
          body.walletAddress,
          provider,
          body.allowBlinkEvmDirectTransfer === true,
          apiKey
        )
      ));
    } catch (error) {
      return sendBuildError(error, res, 'Approval error');
    }
  });

  // HyperCore permit params endpoint (for USDC deposit on Arbitrum)
  app.post(inBothVersions('/hypercore/permit-params'), async (req: Request, res: Response<HyperCorePermitParamsResponse | ErrorResponse>) => {
    try {
      const body = req.body as HyperCorePermitParamsRequest;

      // Validate request
      if (!body.quote) {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: quote',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      if (!body.userArbitrumAddress) {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: userArbitrumAddress',
          code: ERROR_CODES.INVALID_REQUEST,
        });
      }

      const quote = body.quote;

      // Verify quote signature
      if (!verifyQuoteSignature(quote, config.expectedSignerAddress)) {
        return res.status(401).json({
          success: false,
          error: 'Invalid signature for quote',
          code: ERROR_CODES.INVALID_SIGNATURE,
        });
      }

      // Get Arbitrum provider (chainId 42161)
      const arbProvider = getEvmProvider(42161);

      // Get permit params
      const permitParams = await getHyperCorePermitParams(
        quote as Quote,
        body.userArbitrumAddress,
        arbProvider
      );

      return res.json({
        success: true,
        required: true,
        permitParams,
      });
    } catch (error) {
      return sendBuildError(error, res, 'HyperCore permit params error');
    }
  });

  // Error handler
  app.use((err: Error, _req: Request, res: Response<ErrorResponse>, _next: NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
      code: ERROR_CODES.INTERNAL_ERROR,
    });
  });

  return app;
}

function validateRequest(body: BuildTransactionRequest): string | null {
  if (!body.quote) {
    return 'Missing required field: quote';
  }

  if (!body.params) {
    return 'Missing required field: params';
  }

  if (!body.params.destinationAddress) {
    return 'Missing required field: params.destinationAddress';
  }

  const quote = body.quote;

  if (!quote.signature) {
    return 'Quote is missing signature';
  }
  if (!quote.fromChain) {
    return 'Quote is missing fromChain';
  }
  if (!quote.type) {
    return 'Quote is missing type';
  }

  return null;
}

function validateParamsForChain(
  quote: SignedQuote,
  params: BuildEvmTxParams | BuildSvmTxParams | BuildSuiTxParams
): string | null {
  const chainCategory = getChainCategory(quote.fromChain);

  // EVM requires signerChainId
  if (chainCategory === 'evm') {
    const evmParams = params as BuildEvmTxParams;
    // HyperCore withdraws sign typed data with a fixed domain, no signerChainId needed
    if (!evmParams.signerChainId && quote.fromChain !== 'hypercore') {
      return 'EVM transactions require signerChainId in params';
    }
    if (!evmParams.swapperAddress) {
      return 'EVM transactions require swapperAddress in params';
    }
  }

  // SVM requires swapperAddress
  if (chainCategory === 'svm') {
    const svmParams = params as BuildSvmTxParams;
    if (!svmParams.swapperAddress) {
      return 'SVM transactions require swapperAddress in params';
    }
  }

  // SUI requires swapperAddress
  if (chainCategory === 'sui') {
    const suiParams = params as BuildSuiTxParams;
    if (!suiParams.swapperAddress) {
      return 'SUI transactions require swapperAddress in params';
    }
  }

  // A BLINK order carries no payload; building one anyway would silently drop it
  if (quote.type === 'BLINK' && params.customPayload) {
    return 'customPayload is not supported for BLINK quotes';
  }

  const swiftRefundAddress = (params as BuildEvmTxParams | BuildSvmTxParams).swiftRefundAddress;
  if (swiftRefundAddress) {
    if (chainCategory === 'sui') {
      return 'swiftRefundAddress is not supported for swaps from Sui';
    }
    if (quote.type === 'BLINK') {
      return 'swiftRefundAddress is only supported for SWIFT quotes — for BLINK quotes pass refundAddress, with the same value the quote was fetched with';
    }
    if (quote.type !== 'SWIFT') {
      return `swiftRefundAddress is only supported for SWIFT quotes (this quote is ${quote.type}); other quote types always refund to the swapper wallet`;
    }
    // Gasless SWIFT orders must refund to the order signer; HyperCore
    // withdraws are the exception and support a custom refund address
    if (chainCategory === 'evm' && quote.fromChain !== 'hypercore' && quote.gasless) {
      const evmParams = params as BuildEvmTxParams;
      if (swiftRefundAddress.toLowerCase() !== evmParams.swapperAddress?.toLowerCase()) {
        return 'swiftRefundAddress must equal swapperAddress for gasless SWIFT orders — fetch the quote with gasless: false to use a custom refund address';
      }
    }
  }

  const refundAddress = params.refundAddress;
  if (refundAddress) {
    // The SDK knows which wallet each quote type can refund to, and rejects a
    // refundAddress that disagrees with swiftRefundAddress
    try {
      getQuoteRefundAddress(quote, params.swapperAddress, params.destinationAddress, {
        refundAddress,
        swiftRefundAddress,
      });
    } catch (error) {
      return error instanceof Error ? error.message : 'Invalid refundAddress';
    }
    if (quote.type === 'SWIFT' && chainCategory === 'sui') {
      return 'refundAddress is not supported for SWIFT swaps from Sui';
    }
    if (quote.type === 'SWIFT' && chainCategory === 'evm' && quote.fromChain !== 'hypercore' && quote.gasless) {
      if (refundAddress.toLowerCase() !== params.swapperAddress?.toLowerCase()) {
        return 'refundAddress must equal swapperAddress for gasless SWIFT orders — fetch the quote with gasless: false to use a custom refund address';
      }
    }
  }

  return null;
}

// A BLINK order is bound to its recipient and to the wallet that signs the swap
// when the quote is issued. A quote fetched without them carries no order: it
// shows a price but cannot be built. Fetching the quote again with the
// addresses is up to the client.
function incompleteBlinkQuoteError(quote: SignedQuote): string | null {
  if (quote.type !== 'BLINK' || hasBlinkQuoteHash(quote)) {
    return null;
  }
  return 'Incomplete BLINK quote: it was fetched without destinationAddress and swapperAddress, so it carries no order and cannot be built. Fetch the quote again with destinationAddress and swapperAddress (the wallet that signs the swap) and build that one.';
}

// What a quote request can ask the swap to carry, none of which a BLINK order can
function carriesPayload(body: FetchQuoteRequest): boolean {
  return Boolean(body.payload || body.memoHex || body.solanaBridgeOptions?.customPayload);
}

// The id a BLINK order is tracked by on the Mayan explorer
function blinkOrderId(quoteHash: string): string {
  return `BLINK_${quoteHash}`;
}

// A gasless order is accepted once per quote. Submitting one that already
// failed is answered with a 2xx carrying the failed status, which the SDK does
// not treat as an error, so the status is checked here.
function blinkSubmissionFailure(submission: { status: string; error?: string }): string | null {
  if (submission.error || /fail|reject/i.test(submission.status)) {
    return `BLINK gasless order failed${submission.error ? `: ${submission.error}` : ''} — fetch a new quote and build again`;
  }
  return null;
}

// Parse the tokenStandards query param. Accepts a comma-separated string
// (?tokenStandards=erc20,native) or a repeated key (?tokenStandards=erc20&tokenStandards=native).
// Returns { value } for the parsed array (or undefined when omitted) or { error } on a bad value.
function parseTokenStandards(
  raw: unknown,
): { value: TokenStandard[] | undefined } | { error: string } {
  if (raw === undefined) return { value: undefined };

  let parts: string[];
  if (Array.isArray(raw)) {
    parts = raw.flatMap((v) => String(v).split(','));
  } else {
    parts = String(raw).split(',');
  }

  const standards = parts.map((s) => s.trim()).filter((s) => s.length > 0);
  if (standards.length === 0) return { value: undefined };

  const invalid = standards.filter((s) => !VALID_TOKEN_STANDARDS.includes(s as TokenStandard));
  if (invalid.length > 0) {
    return {
      error: `Invalid tokenStandards: ${invalid.join(', ')}. Allowed: ${VALID_TOKEN_STANDARDS.join(', ')}.`,
    };
  }

  return { value: standards as TokenStandard[] };
}

function validateQuoteRequest(body: FetchQuoteRequest): string | null {
  const missingFields: string[] = [];

  if (!body.fromToken) missingFields.push('fromToken');
  if (!body.fromChain) missingFields.push('fromChain');
  if (!body.toToken) missingFields.push('toToken');
  if (!body.toChain) missingFields.push('toChain');
  if (body.slippageBps === undefined) missingFields.push('slippageBps');

  if (missingFields.length > 0) {
    return `Missing required fields: ${missingFields.join(', ')}`;
  }

  // Validate amount - at least one is required
  if (body.amount === undefined && !body.amountIn64) {
    return 'Missing required field: amount or amountIn64 (amountIn64 is recommended for precision)';
  }

  // Validate slippageBps
  if (body.slippageBps !== 'auto' && typeof body.slippageBps !== 'number') {
    return 'slippageBps must be "auto" or a number (basis points, e.g., 50 = 0.5%)';
  }

  // referrers replaces the single referrer/referrerBps params — mixing them is
  // ambiguous and the SDK rejects the referrerBps combination anyway
  if (body.referrers && (body.referrer || body.referrerBps !== undefined)) {
    return 'referrers cannot be combined with referrer/referrerBps — use one referrer scheme';
  }

  return null;
}

/**
 * Create a separate Express app for Prometheus metrics
 * This runs on a different port for security (not exposed publicly)
 */
export function createMetricsServer() {
  const metricsApp = express();

  // Health check for metrics server
  metricsApp.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Prometheus metrics endpoint
  metricsApp.get('/metrics', async (_req: Request, res: Response) => {
    try {
      res.set('Content-Type', 'text/plain');
      res.send(await getMetrics());
    } catch (error) {
      res.status(500).send('Error collecting metrics');
    }
  });

  return metricsApp;
}

export function startServer(config: ServerConfig) {
  const app = createServer(config);
  const metricsApp = createMetricsServer();

  // Start main API server
  const server = app.listen(config.port, () => {
    console.log(`Mayan TX Builder API running on port ${config.port}`);
    console.log(`   Health check: http://localhost:${config.port}/health`);
    console.log(`   Quote endpoint: GET/POST http://localhost:${config.port}/quote`);
    console.log(`   Tokens endpoint: GET http://localhost:${config.port}/tokens?chain=…`);
    console.log(`   All tokens endpoint: GET http://localhost:${config.port}/tokens/all`);
    console.log(`   Build endpoint: POST http://localhost:${config.port}/build`);
    console.log(`   Submit endpoint: POST http://localhost:${config.port}/submit`);
    console.log(`   Approval endpoint: POST http://localhost:${config.port}/approval`);
  });

  // Start metrics server on separate port
  const metricsServer = metricsApp.listen(config.metricsPort, () => {
    console.log(`Prometheus metrics server running on port ${config.metricsPort}`);
    console.log(`   Metrics: http://localhost:${config.metricsPort}/metrics`);
  });

  // Cleanup on server close
  server.on('close', () => {
    metricsServer.close();
  });

  return app;
}

