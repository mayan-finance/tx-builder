import { describe, it, expect, beforeAll } from 'vitest';
import {
  fetchQuote,
  fetchQuoteRaw,
  fetchQuotePost,
  fetchQuotePostRaw,
  buildTransaction,
  buildTransactionRaw,
  executeSolanaTransaction,
  executeSuiTransaction,
  executeEvmTransaction,
  waitForSwapIndexed,
  checkSolanaBalance,
  checkSuiBalance,
  checkEvmBalance,
  fetchPermitParams,
  signPermit,
  approveForwarder,
  getAddresses,
  CHAIN_IDS,
  SERVER_URL,
} from './utils';

// Get addresses from env keypairs or use defaults
const ADDRESSES = getAddresses();

/**
 * E2E Tests for Mayan TX Builder
 *
 * These tests verify the full flow: fetchQuote -> buildTransaction -> execute
 *
 * To run with execution (requires private keys and funds):
 *   EXECUTE=true bun test
 *
 * Environment variables:
 *   - SOLANA_KEY: Base58 encoded Solana private key
 *   - SUI_KEY: Sui private key (suiprivkey... format)
 *   - EVM_KEY: Hex encoded EVM private key
 *   - EXECUTE: Set to "true" to execute transactions
 */

describe('E2E: Sui -> Solana', () => {
  // Test 1: Sui -> Solana (MCTP)
  it('Test 1: Sui USDC -> Solana USDC via MCTP', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
    const toToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const fromChain = 'sui';
    const toChain = 'solana';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    // Check balance before execution
    if (process.env.EXECUTE === 'true') {
      await checkSuiBalance(fromToken, ADDRESSES.sui, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();
    expect(quote.type).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.sui,
      destinationAddress: ADDRESSES.solana,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('sui');
    expect(result.transaction.transaction).toBeDefined();

    const txHash = await executeSuiTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 2: Sui -> Solana (MCTP with native SUI)
  it('Test 2: Sui SUI -> Solana USDC via MCTP', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0x2::sui::SUI';
    const toToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const fromChain = 'sui';
    const toChain = 'solana';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '2000000000'; // 1 SUI (9 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSuiBalance(fromToken, ADDRESSES.sui, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();
    expect(quote.type).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.sui,
      destinationAddress: ADDRESSES.solana,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('sui');

    const txHash = await executeSuiTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('E2E: Sui -> EVM', () => {
  // Test 3: Sui -> Base (MCTP)
  it('Test 3: Sui USDC -> Base USDC via MCTP', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
    const toToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const fromChain = 'sui';
    const toChain = 'base';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSuiBalance(fromToken, ADDRESSES.sui, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.sui,
      destinationAddress: ADDRESSES.evm,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('sui');

    const txHash = await executeSuiTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 4: Sui -> Ethereum (MCTP)
  it('Test 4: Sui USDC -> Ethereum USDC via MCTP', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
    const toToken = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
    const fromChain = 'sui';
    const toChain = 'ethereum';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '5000000'; // 5 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSuiBalance(fromToken, ADDRESSES.sui, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.sui,
      destinationAddress: ADDRESSES.evm,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('sui');

    const txHash = await executeSuiTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('E2E: Solana -> Sui', () => {
  // Test 5: Solana -> Sui (MCTP)
  it('Test 5: Solana USDC -> Sui USDC via MCTP', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const toToken = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
    const fromChain = 'solana';
    const toChain = 'sui';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSolanaBalance(fromToken, ADDRESSES.solana, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.solana,
      destinationAddress: ADDRESSES.sui,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('svm');

    const txHash = await executeSolanaTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 6: Solana -> Sui (MCTP with native SOL)
  it('Test 6: Solana SOL -> Sui USDC via MCTP', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = 'So11111111111111111111111111111111111111112';
    const toToken = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
    const fromChain = 'solana';
    const toChain = 'sui';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '100000000'; // 0.1 SOL (9 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSolanaBalance(fromToken, ADDRESSES.solana, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.solana,
      destinationAddress: ADDRESSES.sui,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('svm');

    const txHash = await executeSolanaTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('E2E: Solana -> EVM', () => {
  // Test 7: Solana -> Base (SWIFT)
  it('Test 7: Solana USDC -> Base USDC via SWIFT', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const toToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const fromChain = 'solana';
    const toChain = 'base';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSolanaBalance(fromToken, ADDRESSES.solana, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      swift: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.solana,
      destinationAddress: ADDRESSES.evm,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('svm');

    const txHash = await executeSolanaTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 8: Solana -> Base (MCTP)
  it('Test 8: Solana USDC -> Base USDC via MCTP', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const toToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const fromChain = 'solana';
    const toChain = 'base';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSolanaBalance(fromToken, ADDRESSES.solana, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.solana,
      destinationAddress: ADDRESSES.evm,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('svm');

    const txHash = await executeSolanaTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 9: Solana -> Arbitrum (SWIFT)
  it('Test 9: Solana USDC -> Arbitrum USDC via SWIFT', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const toToken = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
    const fromChain = 'solana';
    const toChain = 'arbitrum';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSolanaBalance(fromToken, ADDRESSES.solana, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      swift: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.solana,
      destinationAddress: ADDRESSES.evm,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('svm');

    const txHash = await executeSolanaTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('E2E: EVM -> Sui', () => {
  // Test 10: Base -> Sui (MCTP) - Uses pre-approval
  it('Test 10: Base USDC -> Sui USDC via MCTP (Pre-approved)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const toToken = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
    const fromChain = 'base';
    const toChain = 'sui';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
      // Pre-approve forwarder to spend tokens
      const approveTx = await approveForwarder(fromToken, fromChain);
      if (approveTx) console.log('Approval tx:', approveTx);
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.sui,
      signerChainId: CHAIN_IDS.base,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'base');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 11: Ethereum -> Sui (MCTP) - Uses permit signature
  it('Test 11: Ethereum USDC -> Sui USDC via MCTP (Permit)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
    const toToken = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
    const fromChain = 'ethereum';
    const toChain = 'sui';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '5000000'; // 5 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();

    // Get and sign permit
    let permit;
    if (process.env.EXECUTE === 'true') {
      const permitParams = await fetchPermitParams(quote, ADDRESSES.evm);
      permit = await signPermit(permitParams, fromChain);
    }

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.sui,
      signerChainId: CHAIN_IDS.ethereum,
      permit,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'ethereum');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('E2E: EVM -> Solana', () => {
  // Test 12: Base -> Solana (SWIFT) - Uses permit signature
  it('Test 12: Base USDC -> Solana USDC via SWIFT (Permit)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const toToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const fromChain = 'base';
    const toChain = 'solana';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      swift: true,
    });

    expect(quote).toBeDefined();

    // Get and sign permit
    let permit;
    if (process.env.EXECUTE === 'true') {
      const permitParams = await fetchPermitParams(quote, ADDRESSES.evm);
      permit = await signPermit(permitParams, fromChain);
    }

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
      permit,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'base');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 13: Base -> Solana (Fast MCTP) - Uses pre-approval
  it('Test 13: Base USDC -> Solana USDC via Fast MCTP (Pre-approved)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const toToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const fromChain = 'base';
    const toChain = 'solana';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
      // Pre-approve forwarder to spend tokens
      const approveTx = await approveForwarder(fromToken, fromChain);
      if (approveTx) console.log('Approval tx:', approveTx);
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      fastMctp: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'base');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 14: Arbitrum -> Solana (SWIFT) - Uses permit signature
  it('Test 14: Arbitrum USDC -> Solana USDC via SWIFT (Permit)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
    const toToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const fromChain = 'arbitrum';
    const toChain = 'solana';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      swift: true,
    });

    expect(quote).toBeDefined();

    // Get and sign permit
    let permit;
    if (process.env.EXECUTE === 'true') {
      const permitParams = await fetchPermitParams(quote, ADDRESSES.evm);
      permit = await signPermit(permitParams, fromChain);
    }

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.arbitrum,
      permit,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'arbitrum');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 15: Polygon -> Solana (SWIFT) - Uses pre-approval
  it('Test 15: Polygon USDC -> Solana USDC via SWIFT (Pre-approved)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';
    const toToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const fromChain = 'polygon';
    const toChain = 'solana';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
      // Pre-approve forwarder to spend tokens
      const approveTx = await approveForwarder(fromToken, fromChain);
      if (approveTx) console.log('Approval tx:', approveTx);
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      swift: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.polygon,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'polygon');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('E2E: EVM -> EVM (Cross-chain)', () => {
  // Test 16: Base -> Arbitrum (SWIFT) - Uses pre-approval
  it('Test 16: Base USDC -> Arbitrum USDC via SWIFT (Pre-approved)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const toToken = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
    const fromChain = 'base';
    const toChain = 'arbitrum';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
      // Pre-approve forwarder to spend tokens
      const approveTx = await approveForwarder(fromToken, fromChain);
      if (approveTx) console.log('Approval tx:', approveTx);
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      swift: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.evm,
      signerChainId: CHAIN_IDS.base,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'base');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 17: Arbitrum -> Polygon (MCTP) - Uses pre-approval
  it('Test 17: Arbitrum USDC -> Polygon USDC via MCTP (Pre-approved)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
    const toToken = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';
    const fromChain = 'arbitrum';
    const toChain = 'polygon';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
      // Pre-approve forwarder to spend tokens
      const approveTx = await approveForwarder(fromToken, fromChain);
      if (approveTx) console.log('Approval tx:', approveTx);
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      mctp: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.evm,
      signerChainId: CHAIN_IDS.arbitrum,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'arbitrum');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 18: Ethereum -> Base (SWIFT) - Uses permit signature
  it('Test 18: Ethereum USDC -> Base USDC via SWIFT (Permit)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
    const toToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const fromChain = 'ethereum';
    const toChain = 'base';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '5000000'; // 5 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      swift: true,
    });

    expect(quote).toBeDefined();

    // Get and sign permit
    let permit;
    if (process.env.EXECUTE === 'true') {
      const permitParams = await fetchPermitParams(quote, ADDRESSES.evm);
      permit = await signPermit(permitParams, fromChain);
    }

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.evm,
      signerChainId: CHAIN_IDS.ethereum,
      permit,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'ethereum');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('E2E: Monochain Swaps', () => {
  // Test 19: Solana Monochain (SOL -> USDC)
  it('Test 19: Solana SOL -> USDC (Monochain)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = 'So11111111111111111111111111111111111111112';
    const toToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const fromChain = 'solana';
    const toChain = 'solana';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '20000000'; // 0.02 SOL (9 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkSolanaBalance(fromToken, ADDRESSES.solana, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      monoChain: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.solana,
      destinationAddress: ADDRESSES.solana,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('svm');

    const txHash = await executeSolanaTransaction(result);
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });

  // Test 20: Base Monochain (ETH -> USDC)
  it('Test 20: Base ETH -> USDC (Monochain)', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0x0000000000000000000000000000000000000000';
    const toToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const fromChain = 'base';
    const toChain = 'base';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '300000000000000'; // 0.0003 ETH (18 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      monoChain: true,
    });

    expect(quote).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.evm,
      signerChainId: CHAIN_IDS.base,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');

    const txHash = await executeEvmTransaction(result, 'base');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('E2E: EVM with Permit', () => {
  // Test 21: Base -> Solana with Permit (SWIFT)
  it('Test 21: Base USDC -> Solana USDC via SWIFT with Permit', async () => {
    // ============ FILL THESE VALUES ============
    const fromToken = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const toToken = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const fromChain = 'base';
    const toChain = 'solana';
    const slippage: 'auto' | number = 'auto';
    const amountIn64 = '3000000'; // 3 USDC (6 decimals)
    // ===========================================

    if (process.env.EXECUTE === 'true') {
      await checkEvmBalance(fromToken, ADDRESSES.evm, fromChain, BigInt(amountIn64));
    }

    const quote = await fetchQuote({
      fromToken,
      fromChain,
      toToken,
      toChain,
      amountIn64,
      slippageBps: slippage,
      swift: true,
    });

    expect(quote).toBeDefined();
    expect(quote.type).toBe('SWIFT');

    // Get permit params from the server
    const permitParams = await fetchPermitParams(quote, ADDRESSES.evm);
    expect(permitParams).toBeDefined();
    expect(permitParams.domain).toBeDefined();
    expect(permitParams.types).toBeDefined();
    expect(permitParams.value).toBeDefined();

    // Sign permit if executing
    let permit;
    if (process.env.EXECUTE === 'true') {
      permit = await signPermit(permitParams, fromChain);
      expect(permit.v).toBeDefined();
      expect(permit.r).toBeDefined();
      expect(permit.s).toBeDefined();
    }

    // Build transaction with permit
    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
      permit,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');
    expect(result.transaction.transaction).toBeDefined();

    const txHash = await executeEvmTransaction(result, 'base');
    if (txHash) {
      console.log('Tx hash:', txHash);
      const swapData = await waitForSwapIndexed(txHash);
      console.log('Swap indexed:', swapData.status);
    }
  });
});

describe('Referrers (multi-referrer fees)', () => {
  const USDC_BASE = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
  const USDC_SOLANA = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

  // Fee split between two wallets per network type
  const REFERRERS = {
    evm: [
      { address: ADDRESSES.evm, bps: 10 },
      { address: '0x1111111111111111111111111111111111111111', bps: 5 },
    ],
    solana: [
      { address: ADDRESSES.solana, bps: 10 },
      { address: '7HN4qCvG2dP5oagZRxj2dTGPhksgRnKCaLPjtjKEr1Ho', bps: 5 },
    ],
  };

  // Test 23: EVM source — quote bound to referrers, build with same referrers
  it('Test 23: Base USDC -> Solana USDC via SWIFT with multi-referrers', async () => {
    const quotes = await fetchQuotePost({
      fromToken: USDC_BASE,
      fromChain: 'base',
      toToken: USDC_SOLANA,
      toChain: 'solana',
      amountIn64: '5000000',
      slippageBps: 'auto',
      swift: true,
      referrers: REFERRERS,
    });
    const quote = quotes.find((q: any) => q.type === 'SWIFT');
    expect(quote).toBeDefined();
    // Quote must be bound to the referrer list it was fetched with
    expect(quote.mixedRefAddress).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
      referrerAddresses: REFERRERS,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');
  });

  // Test 24: Solana source — quote bound to referrers, build with same referrers
  it('Test 24: Solana USDC -> Base USDC via SWIFT with multi-referrers', async () => {
    const quotes = await fetchQuotePost({
      fromToken: USDC_SOLANA,
      fromChain: 'solana',
      toToken: USDC_BASE,
      toChain: 'base',
      amountIn64: '5000000',
      slippageBps: 'auto',
      swift: true,
      referrers: REFERRERS,
    });
    const quote = quotes.find((q: any) => q.type === 'SWIFT');
    expect(quote).toBeDefined();
    expect(quote.mixedRefAddress).toBeDefined();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.solana,
      destinationAddress: ADDRESSES.evm,
      referrerAddresses: REFERRERS,
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('svm');
  });

  // Test 25: quote fetched WITHOUT referrers cannot be built WITH referrers
  it('Test 25: Build with referrers rejects a quote fetched without them', async () => {
    const quote = await fetchQuote({
      fromToken: USDC_BASE,
      fromChain: 'base',
      toToken: USDC_SOLANA,
      toChain: 'solana',
      amountIn64: '5000000',
      slippageBps: 'auto',
      swift: true,
    });
    expect(quote.type).toBe('SWIFT');
    expect(quote.mixedRefAddress).toBeUndefined();

    const result = await buildTransactionRaw(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
      referrerAddresses: REFERRERS,
    });

    expect(result.data.success).toBe(false);
    expect(result.data.error).toContain('Mixed referrer address mismatch');
  });

  // Test 26: quote fetched WITH referrers cannot be built with the legacy
  // single-referrer object
  it('Test 26: Build with legacy referrerAddresses rejects a multi-referrer quote', async () => {
    const quotes = await fetchQuotePost({
      fromToken: USDC_BASE,
      fromChain: 'base',
      toToken: USDC_SOLANA,
      toChain: 'solana',
      amountIn64: '5000000',
      slippageBps: 'auto',
      swift: true,
      referrers: REFERRERS,
    });
    const quote = quotes.find((q: any) => q.type === 'SWIFT');
    expect(quote?.mixedRefAddress).toBeDefined();

    const result = await buildTransactionRaw(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
      referrerAddresses: { evm: ADDRESSES.evm },
    });

    expect(result.data.success).toBe(false);
    expect(result.data.error).toContain('Mixed referrer address mismatch');
  });

  // Test 27: legacy single-referrer build keeps working (backward compat)
  it('Test 27: Build with legacy referrerAddresses object still works', async () => {
    const quote = await fetchQuote({
      fromToken: USDC_BASE,
      fromChain: 'base',
      toToken: USDC_SOLANA,
      toChain: 'solana',
      amountIn64: '5000000',
      slippageBps: 'auto',
      swift: true,
    });
    expect(quote.type).toBe('SWIFT');

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
      referrerAddresses: { evm: ADDRESSES.evm, solana: ADDRESSES.solana },
    });

    expect(result.success).toBe(true);
    expect(result.transaction.chainCategory).toBe('evm');
  });

  // Test 28: referrers request validation
  it('Test 28: referrers is rejected on GET /quote and when mixed with referrerBps', async () => {
    // GET /quote cannot carry structured referrers
    const getRes = await fetch(
      `${SERVER_URL}/quote?fromToken=${USDC_BASE}&fromChain=base&toToken=${USDC_SOLANA}&toChain=solana&amountIn64=5000000&slippageBps=auto&referrers=abc`
    );
    expect(getRes.status).toBe(400);
    const getData = await getRes.json();
    expect(getData.error).toContain('referrers');

    // referrers and referrer/referrerBps are mutually exclusive
    const postRes = await fetchQuotePostRaw({
      fromToken: USDC_BASE,
      fromChain: 'base',
      toToken: USDC_SOLANA,
      toChain: 'solana',
      amountIn64: '5000000',
      slippageBps: 'auto',
      referrerBps: 5,
      referrers: REFERRERS,
    });
    expect(postRes.status).toBe(400);
    expect(postRes.data.error).toContain('referrers cannot be combined');
  });
});

describe('Swift refund address validation', () => {
  const USDC_BASE = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
  const USDC_SOLANA = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const OTHER_ADDRESS = '0x1111111111111111111111111111111111111111';

  // Test 29: swiftRefundAddress is SWIFT-only
  it('Test 29: swiftRefundAddress on a non-SWIFT quote returns 400', async () => {
    const quote = await fetchQuote({
      fromToken: USDC_BASE,
      fromChain: 'base',
      toToken: USDC_SOLANA,
      toChain: 'solana',
      amountIn64: '5000000',
      slippageBps: 'auto',
      mctp: true,
    });
    expect(quote.type).toBe('MCTP');

    const result = await buildTransactionRaw(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
      swiftRefundAddress: OTHER_ADDRESS,
    });

    expect(result.status).toBe(400);
    expect(result.data.error).toContain('only supported for SWIFT');
  });

  // Test 30: SWIFT + swiftRefundAddress builds; gasless orders must refund
  // to the signer
  it('Test 30: swiftRefundAddress on a SWIFT quote builds the order', async () => {
    const quote = await fetchQuote({
      fromToken: USDC_BASE,
      fromChain: 'base',
      toToken: USDC_SOLANA,
      toChain: 'solana',
      amountIn64: '5000000',
      slippageBps: 'auto',
      swift: true,
    });
    expect(quote.type).toBe('SWIFT');

    const result = await buildTransactionRaw(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
      swiftRefundAddress: OTHER_ADDRESS,
    });

    if (quote.gasless) {
      expect(result.status).toBe(400);
      expect(result.data.error).toContain('must equal swapperAddress');
    } else {
      expect(result.data.success).toBe(true);
      expect(result.data.transaction.chainCategory).toBe('evm');
    }
  });
});

describe('Quote Error Handling', () => {
  // Test 22: SDK error propagation (amount too small)
  it('Test 22: Quote returns SDK error for amount too small', async () => {
    const result = await fetchQuoteRaw({
      fromToken: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      fromChain: 'solana',
      toToken: '0x0000000000000000000000000000000000000000',
      toChain: 'bsc',
      amountIn64: '1', // 0.000001 USDC - way too small
      slippageBps: 'auto',
      swift: true,
    });

    // Should return 400, not 500
    expect(result.status).toBe(400);
    expect(result.data.success).toBe(false);
    // Should propagate the SDK error code and message
    expect(result.data.code).toBe('AMOUNT_TOO_SMALL');
    expect(result.data.error).toContain('Amount too small');
    // Should include data from SDK
    expect(result.data.data).toBeDefined();
    expect(result.data.data.minAmountIn).toBeDefined();
  });
});
