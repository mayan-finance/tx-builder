import { describe, it, expect, beforeAll } from 'vitest';
import { ethers } from 'ethers';
import { VersionedTransaction } from '@solana/web3.js';
import { addresses as sdkAddresses } from '@mayanfinance/swap-sdk';
import {
  fetchQuote,
  fetchQuoteRaw,
  fetchQuotePost,
  fetchQuotePostRaw,
  getQuoteRaw,
  postJsonRaw,
  fetchBlinkQuote,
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
      // Where Blink serves the route, its quote replaces the SWIFT one in the list
      blink: false,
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
      // Where Blink serves the route, its quote replaces the SWIFT one in the list
      blink: false,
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
      // Where Blink serves the route, its quote replaces the SWIFT one in the list
      blink: false,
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

// ---------------------------------------------------------------------------
// swap-sdk 16: BLINK quotes, the approval endpoint and refundAddress.
//
// Blink serves a route only while it holds inventory for it, so a test that
// needs a BLINK quote skips itself when none is offered instead of failing.
// ---------------------------------------------------------------------------

const BLINK_TOKENS = {
  usdcBase: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  usdcArbitrum: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
  usdcSolana: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  usdcSui: '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC',
};
const OTHER_EVM_ADDRESS = '0x1111111111111111111111111111111111111111';
const OTHER_SOLANA_ADDRESS = '7HN4qCvG2dP5oagZRxj2dTGPhksgRnKCaLPjtjKEr1Ho';

const isBlink = (quote: any) => quote.type === 'BLINK';

describe('BLINK quotes: default, opt-out and price previews', () => {
  // Solana -> Base is a route where BLINK ranks first whenever it is offered
  const route = {
    fromToken: BLINK_TOKENS.usdcSolana,
    fromChain: 'solana',
    toToken: BLINK_TOKENS.usdcBase,
    toChain: 'base',
    amountIn64: '5000000',
    slippageBps: 'auto',
  };
  const evmRoute = {
    fromToken: BLINK_TOKENS.usdcArbitrum,
    fromChain: 'arbitrum',
    toToken: BLINK_TOKENS.usdcBase,
    toChain: 'base',
    amountIn64: '50000000',
    slippageBps: 'auto',
  };
  const blinkOrder = (quote: any) => quote.blinkQuote?.crossChain ?? quote.blinkQuote?.sameChainSwap;

  // Test 31: BLINK is on by default, as in the SDK, and can be turned off per request
  it('Test 31: /quote offers BLINK by default and leaves it out with blink=false', async (ctx) => {
    const off = await getQuoteRaw({ ...route, blink: 'false' });
    expect(off.status).toBe(200);
    expect(off.data.quotes.length).toBeGreaterThan(0);
    expect(off.data.quotes.some(isBlink)).toBe(false);

    const offWithAddresses = await getQuoteRaw({
      ...route,
      blink: 'false',
      destinationAddress: ADDRESSES.evm,
      swapperAddress: ADDRESSES.solana,
    });
    expect(offWithAddresses.data.quotes.some(isBlink)).toBe(false);

    const byDefault = await getQuoteRaw(route);
    expect(byDefault.status).toBe(200);
    expect(byDefault.data.quotes.length).toBeGreaterThan(0);
    // Whether Blink serves the route right now depends on its inventory
    if (!byDefault.data.quotes.some(isBlink)) return ctx.skip();

    const explicit = await getQuoteRaw({ ...route, blink: 'true' });
    expect(explicit.status).toBe(200);
    expect(explicit.data.quotes.some(isBlink)).toBe(true);
  });

  // Test 32: a BLINK order carries no payload or memo
  it('Test 32: a request with a payload or memo never gets a BLINK quote', async () => {
    const expectNoBlink = (result: { status: number; data: any }) => {
      if (result.status === 200) {
        expect(result.data.quotes.length).toBeGreaterThan(0);
        expect(result.data.quotes.some(isBlink)).toBe(false);
      } else {
        // BLINK was the only route the price API offered
        expect(result.status).toBe(400);
        expect(result.data.code).toBe('PAYLOAD_NOT_SUPPORTED');
        expect(result.data.error).toContain('not supported on this route');
      }
    };
    const addresses = { destinationAddress: ADDRESSES.evm, swapperAddress: ADDRESSES.solana };

    expectNoBlink(await fetchQuotePostRaw({ ...route, ...addresses, payload: '0x1234' }));
    expectNoBlink(await fetchQuotePostRaw({ ...route, ...addresses, solanaBridgeOptions: { customPayload: '1234' } }));
    expectNoBlink(await getQuoteRaw({ ...route, memoHex: '0x1234' }));
    // Sending blink: true next to a payload is not an error of its own
    expectNoBlink(await fetchQuotePostRaw({ ...route, blink: true, payload: '0x1234' }));

    // With BLINK turned off the routes that carry a payload are all there
    const off = await fetchQuotePostRaw({ ...route, blink: false, payload: '0x1234' });
    expect(off.status).toBe(200);
    expect(off.data.quotes.some(isBlink)).toBe(false);
  });

  // Test 33: the order is bound to recipient and signer when the quote is issued
  it('Test 33: a BLINK quote carries its order only when fetched with the addresses', async (ctx) => {
    const preview = await getQuoteRaw(route);
    expect(preview.status).toBe(200);
    const previews = preview.data.quotes.filter(isBlink);
    for (const quote of previews) {
      expect(blinkOrder(quote)?.quoteHash).toBeUndefined();
      expect(quote.signature).toBeDefined();
    }

    const complete = await getQuoteRaw({
      ...route,
      destinationAddress: ADDRESSES.evm,
      swapperAddress: ADDRESSES.solana,
    });
    expect(complete.status).toBe(200);
    const completes = complete.data.quotes.filter(isBlink);
    for (const quote of completes) {
      expect(blinkOrder(quote)?.quoteHash).toMatch(/^0x[0-9a-f]{64}$/);
      expect(quote.signature).toBeDefined();
    }

    if (previews.length === 0 && completes.length === 0) return ctx.skip();
  });

  // Test 34: fetching the quote again with the addresses is up to the client
  it('Test 34: a BLINK quote fetched without the addresses is refused with QUOTE_INCOMPLETE', async (ctx) => {
    const { data } = await getQuoteRaw(route);
    const preview = data.quotes?.find(isBlink);
    const evm = await getQuoteRaw(evmRoute);
    const evmPreview = evm.data.quotes?.find(isBlink);
    if (!preview && !evmPreview) return ctx.skip();

    const expectIncomplete = (result: { status: number; data: any }) => {
      expect(result.status).toBe(400);
      expect(result.data.code).toBe('QUOTE_INCOMPLETE');
      expect(result.data.error).toContain('Fetch the quote again with destinationAddress and swapperAddress');
    };

    if (preview) {
      expectIncomplete(await buildTransactionRaw(preview, {
        swapperAddress: ADDRESSES.solana,
        destinationAddress: ADDRESSES.evm,
      }));
    }

    if (evmPreview) {
      expectIncomplete(await buildTransactionRaw(evmPreview, {
        swapperAddress: ADDRESSES.evm,
        destinationAddress: ADDRESSES.evm,
        signerChainId: CHAIN_IDS.arbitrum,
      }));
      expectIncomplete(await postJsonRaw('/approval', { quote: evmPreview, walletAddress: ADDRESSES.evm }));
      expectIncomplete(await postJsonRaw('/permit-params', { quote: evmPreview, walletAddress: ADDRESSES.evm }));

      // The same route fetched with the addresses builds
      const complete = await fetchBlinkQuote({
        ...evmRoute,
        destinationAddress: ADDRESSES.evm,
        swapperAddress: ADDRESSES.evm,
      });
      if (complete) {
        const built = await buildTransactionRaw(complete, {
          swapperAddress: ADDRESSES.evm,
          destinationAddress: ADDRESSES.evm,
          signerChainId: CHAIN_IDS.arbitrum,
        });
        expect(built.status).toBe(200);
        expect(built.data.transaction.quoteType).toBe('BLINK');
      }
    }
  });
});

describe('BLINK quotes', () => {
  const baseToSolana = (swapperAddress: string, extra: Record<string, string> = {}) => ({
    fromToken: BLINK_TOKENS.usdcBase,
    fromChain: 'base',
    toToken: BLINK_TOKENS.usdcSolana,
    toChain: 'solana',
    amountIn64: '5000000',
    destinationAddress: ADDRESSES.solana,
    swapperAddress,
    ...extra,
  });

  // Test 35: BLINK deposits bypass the forwarder; /approval names the contract to approve
  it('Test 35: Base USDC -> Solana USDC via BLINK builds a deposit and names its spender', async (ctx) => {
    const quote = await fetchBlinkQuote(baseToSolana(ADDRESSES.evm));
    if (!quote) return ctx.skip();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
    });
    const tx = result.transaction;
    expect(tx.chainCategory).toBe('evm');
    expect(tx.quoteType).toBe('BLINK');
    expect(tx.gasless).toBe(false);
    expect(tx.directTransfer).toBeUndefined();
    expect(tx.transaction.to.toLowerCase()).not.toBe(sdkAddresses.MAYAN_FORWARDER_CONTRACT.toLowerCase());
    expect(tx.transaction.to.toLowerCase()).not.toBe(BLINK_TOKENS.usdcBase);

    const approval = await postJsonRaw('/approval', { quote, walletAddress: ADDRESSES.evm });
    expect(approval.status).toBe(200);
    expect(approval.data.required).toBe(true);
    expect(approval.data.token.toLowerCase()).toBe(BLINK_TOKENS.usdcBase);
    expect(approval.data.amount).toBe('5000000');
    // The deposit is pulled by the contract the transaction calls
    expect(approval.data.spender.toLowerCase()).toBe(tx.transaction.to.toLowerCase());
    if (!approval.data.allowanceEnough) {
      expect(approval.data.transactions.length).toBeGreaterThan(0);
      expect(approval.data.transactions[0].to.toLowerCase()).toBe(BLINK_TOKENS.usdcBase);
      expect(approval.data.transactions[0].chainId).toBe(CHAIN_IDS.base);
    }

    // A permit for a BLINK deposit never names the forwarder
    const permit = await postJsonRaw('/permit-params', { quote, walletAddress: ADDRESSES.evm });
    expect(permit.status).toBe(200);
    if (permit.data.required) {
      expect(permit.data.permitParams.value.spender.toLowerCase())
        .not.toBe(sdkAddresses.MAYAN_FORWARDER_CONTRACT.toLowerCase());
      expect(permit.data.permitParams.value.value).toBe('5000000');
    }
  });

  // Test 36: the direct transfer is opt-in and only for an externally owned swapper
  it('Test 36: allowBlinkEvmDirectTransfer turns the deposit into a plain transfer for an EOA', async (ctx) => {
    // A wallet that has never been used: no code, so a plain EOA
    const eoa = ethers.Wallet.createRandom().address;
    const quote = await fetchBlinkQuote(baseToSolana(eoa));
    if (!quote || !quote.blinkQuote?.crossChain?.directTransfer) return ctx.skip();

    const params = { swapperAddress: eoa, destinationAddress: ADDRESSES.solana, signerChainId: CHAIN_IDS.base };

    const viaEscrow = await buildTransaction(quote, params);
    expect(viaEscrow.transaction.directTransfer).toBeUndefined();
    expect(viaEscrow.transaction.transaction.to.toLowerCase()).not.toBe(BLINK_TOKENS.usdcBase);

    const direct = await buildTransaction(quote, { ...params, allowBlinkEvmDirectTransfer: true });
    expect(direct.transaction.directTransfer).toBe(true);
    expect(direct.transaction.transaction.to.toLowerCase()).toBe(BLINK_TOKENS.usdcBase);
    // transfer(address,uint256) followed by the 32-byte quote hash: exactly 100 bytes
    expect(direct.transaction.transaction.data.startsWith('0xa9059cbb')).toBe(true);
    expect(direct.transaction.transaction.data.length).toBe(2 + 100 * 2);
    expect(direct.transaction.transaction.data.endsWith(quote.blinkQuote.crossChain.quoteHash.slice(2))).toBe(true);

    // The approval endpoints describe the same deposit when given the same flag
    const approval = await postJsonRaw('/approval', { quote, walletAddress: eoa, allowBlinkEvmDirectTransfer: true });
    expect(approval.data.required).toBe(false);
    const permit = await postJsonRaw('/permit-params', { quote, walletAddress: eoa, allowBlinkEvmDirectTransfer: true });
    expect(permit.data.required).toBe(false);
    const approvalWithoutFlag = await postJsonRaw('/approval', { quote, walletAddress: eoa });
    expect(approvalWithoutFlag.data.required).toBe(true);
  });

  // Test 37: a BLINK order is bound to what it was quoted for
  it('Test 37: BLINK build rejects a payload, the SWIFT refund param and another recipient', async (ctx) => {
    const quote = await fetchBlinkQuote(baseToSolana(ADDRESSES.evm));
    if (!quote) return ctx.skip();
    const params = { swapperAddress: ADDRESSES.evm, destinationAddress: ADDRESSES.solana, signerChainId: CHAIN_IDS.base };

    const withPayload = await buildTransactionRaw(quote, { ...params, customPayload: '0x1234' });
    expect(withPayload.status).toBe(400);
    expect(withPayload.data.error).toContain('customPayload is not supported for BLINK');

    const swiftRefund = await buildTransactionRaw(quote, { ...params, swiftRefundAddress: OTHER_EVM_ADDRESS });
    expect(swiftRefund.status).toBe(400);
    expect(swiftRefund.data.error).toContain('pass refundAddress');

    const otherRecipient = await buildTransactionRaw(quote, { ...params, destinationAddress: OTHER_SOLANA_ADDRESS });
    expect(otherRecipient.data.success).toBe(false);
    expect(otherRecipient.data.error).toContain('bound to recipient');

    const tampered = JSON.parse(JSON.stringify(quote));
    tampered.blinkQuote.crossChain.orderParams.recipient = OTHER_SOLANA_ADDRESS;
    const badSignature = await buildTransactionRaw(tampered, { ...params, destinationAddress: OTHER_SOLANA_ADDRESS });
    expect(badSignature.status).toBe(401);
  });

  // Test 38: the refund address is fixed when the quote is fetched
  it('Test 38: BLINK refundAddress must match the one the quote was fetched with', async (ctx) => {
    const refundAddress = ethers.Wallet.createRandom().address;
    const quote = await fetchBlinkQuote(baseToSolana(ADDRESSES.evm, { refundAddress }));
    if (!quote) return ctx.skip();
    expect(quote.blinkQuote.crossChain.orderParams.refundAddress.toLowerCase()).toBe(refundAddress.toLowerCase());

    const params = { swapperAddress: ADDRESSES.evm, destinationAddress: ADDRESSES.solana, signerChainId: CHAIN_IDS.base };

    const same = await buildTransactionRaw(quote, { ...params, refundAddress });
    expect(same.data.success).toBe(true);

    const missing = await buildTransactionRaw(quote, params);
    expect(missing.data.success).toBe(false);
    expect(missing.data.error).toContain('bound to refund address');
  });

  // Test 39: Solana - a normal deposit, and a sponsored one that only /submit can relay
  it('Test 39: Solana USDC -> Base USDC via BLINK, normal and gasless', async (ctx) => {
    const query = {
      fromToken: BLINK_TOKENS.usdcSolana,
      fromChain: 'solana',
      toToken: BLINK_TOKENS.usdcBase,
      toChain: 'base',
      amountIn64: '5000000',
      destinationAddress: ADDRESSES.evm,
      swapperAddress: ADDRESSES.solana,
    };
    const params = { swapperAddress: ADDRESSES.solana, destinationAddress: ADDRESSES.evm };

    const quote = await fetchBlinkQuote(query);
    const gaslessQuote = await fetchBlinkQuote({ ...query, gasless: 'true' });
    if (!quote && !gaslessQuote) return ctx.skip();

    if (quote) {
      const result = await buildTransaction(quote, params);
      expect(result.transaction.chainCategory).toBe('svm');
      expect(result.transaction.quoteType).toBe('BLINK');
      expect(result.transaction.gasless).toBeUndefined();
      const tx = VersionedTransaction.deserialize(Buffer.from(result.transaction.transaction, 'base64'));
      expect(tx.message.staticAccountKeys[0].toBase58()).toBe(ADDRESSES.solana);
    }

    if (gaslessQuote) {
      const result = await buildTransaction(gaslessQuote, params);
      expect(result.transaction.chainCategory).toBe('svm');
      expect(result.transaction.gasless).toBe(true);
      expect(result.transaction.submitParams.quoteHash).toBe(gaslessQuote.blinkQuote.crossChain.quoteHash);
      // Existing clients deserialize builds as versioned transactions - that keeps working
      const tx = VersionedTransaction.deserialize(Buffer.from(result.transaction.transaction, 'base64'));
      const signers = tx.message.staticAccountKeys
        .slice(0, tx.message.header.numRequiredSignatures)
        .map((key) => key.toBase58());
      // The Blink sponsor pays the fee; the swapper only co-signs
      expect(signers[0]).not.toBe(ADDRESSES.solana);
      expect(signers).toContain(ADDRESSES.solana);
    }
  });

  // Test 40: EVM gasless - same { typedData, submitParams } contract as SWIFT gasless
  it('Test 40: Arbitrum USDC -> Base USDC via gasless BLINK returns Permit2 typed data', async (ctx) => {
    const quote = await fetchBlinkQuote({
      fromToken: BLINK_TOKENS.usdcArbitrum,
      fromChain: 'arbitrum',
      toToken: BLINK_TOKENS.usdcBase,
      toChain: 'base',
      amountIn64: '50000000',
      gasless: 'true',
      destinationAddress: ADDRESSES.evm,
      swapperAddress: ADDRESSES.evm,
    });
    if (!quote) return ctx.skip();

    // Gasless BLINK deposits are pulled through Permit2
    const approval = await postJsonRaw('/approval', { quote, walletAddress: ADDRESSES.evm });
    expect(approval.data.required).toBe(true);
    expect(approval.data.spender.toLowerCase()).toBe(sdkAddresses.BLINK_PERMIT2_ADDRESS.toLowerCase());
    expect(approval.data.approveAmount).toBe(ethers.MaxUint256.toString());

    const permitParams = await postJsonRaw('/permit-params', { quote, walletAddress: ADDRESSES.evm });
    expect(permitParams.status).toBe(200);
    // The permit is only needed while Permit2 has no allowance on the token
    expect(permitParams.data.required).toBe(!approval.data.allowanceEnough);

    const params: Record<string, unknown> = {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.evm,
      signerChainId: CHAIN_IDS.arbitrum,
    };
    if (permitParams.data.required) {
      expect(permitParams.data.permitParams.value.spender.toLowerCase())
        .toBe(sdkAddresses.BLINK_PERMIT2_ADDRESS.toLowerCase());
      expect(permitParams.data.permitParams.value.value).toBe(ethers.MaxUint256.toString());
      if (!process.env.EVM_KEY) {
        // Without the wallet key the permit cannot be signed: the build must say what is missing
        const unbuilt = await buildTransactionRaw(quote, params);
        expect(unbuilt.data.success).toBe(false);
        expect(unbuilt.data.error).toContain('Permit2');
        return;
      }
      params.permit = await signPermit(permitParams.data.permitParams, 'arbitrum');
    }

    const result = await buildTransaction(quote, params);
    const tx = result.transaction;
    expect(tx.chainCategory).toBe('evm');
    expect(tx.gasless).toBe(true);
    expect(tx.typedData.domain.name).toBe('Permit2');
    expect(tx.typedData.types.PermitWitnessTransferFrom).toBeDefined();
    expect(tx.typedData.value.witness.quoteHash).toBe(quote.blinkQuote.crossChain.quoteHash);
    expect(tx.submitParams.quoteHash).toBe(quote.blinkQuote.crossChain.quoteHash);
    expect(tx.submitParams.order.owner.toLowerCase()).toBe(ADDRESSES.evm.toLowerCase());
    // signTypedData-ready: ethers must accept exactly these three arguments
    expect(() => ethers.TypedDataEncoder.hash(tx.typedData.domain, tx.typedData.types, tx.typedData.value)).not.toThrow();
  });

  // Test 41: /submit refuses incomplete gasless BLINK objects before calling the relayer
  it('Test 41: /submit validates gasless BLINK transactions', async () => {
    const submitParams = { quoteHash: '0x' + '11'.repeat(32), orderParams: { srcChain: 'solana' } };

    const svmNoRelayData = await postJsonRaw('/submit', {
      transaction: { chainCategory: 'svm', quoteType: 'BLINK', gasless: true, transaction: 'AQ==' },
      signedTransaction: 'AQ==',
    });
    expect(svmNoRelayData.status).toBe(400);
    expect(svmNoRelayData.data.error).toContain('Unsupported transaction');

    const svmNotGasless = await postJsonRaw('/submit', {
      transaction: { chainCategory: 'svm', quoteType: 'SWIFT', transaction: 'AQ==' },
      signedTransaction: 'AQ==',
    });
    expect(svmNotGasless.status).toBe(400);

    const svmUnsigned = await postJsonRaw('/submit', {
      transaction: { chainCategory: 'svm', quoteType: 'BLINK', gasless: true, transaction: 'AQ==', submitParams },
    });
    expect(svmUnsigned.status).toBe(400);
    expect(svmUnsigned.data.error).toContain('signedTransaction');

    const suiUnsigned = await postJsonRaw('/submit', {
      transaction: { chainCategory: 'sui', quoteType: 'BLINK', gasless: true, transaction: 'AQ==', submitParams },
    });
    expect(suiUnsigned.status).toBe(400);
    expect(suiUnsigned.data.error).toContain('signature');

    const evmNoOrder = await postJsonRaw('/submit', {
      transaction: {
        chainCategory: 'evm',
        quoteType: 'BLINK',
        gasless: true,
        typedData: { domain: {}, types: { PermitWitnessTransferFrom: [] }, value: {} },
        submitParams,
      },
      signature: '0xabc',
    });
    expect(evmNoOrder.status).toBe(400);
    expect(evmNoOrder.data.error).toContain('submitParams');
  });

  // Test 42: Sui source
  it('Test 42: Sui USDC -> Solana USDC via BLINK builds a deposit', async (ctx) => {
    const quote = await fetchBlinkQuote({
      fromToken: BLINK_TOKENS.usdcSui,
      fromChain: 'sui',
      toToken: BLINK_TOKENS.usdcSolana,
      toChain: 'solana',
      amountIn64: '3000000',
      destinationAddress: ADDRESSES.solana,
      swapperAddress: ADDRESSES.sui,
    });
    if (!quote) return ctx.skip();

    const result = await buildTransaction(quote, {
      swapperAddress: ADDRESSES.sui,
      destinationAddress: ADDRESSES.solana,
    });
    expect(result.transaction.chainCategory).toBe('sui');
    expect(result.transaction.quoteType).toBe('BLINK');
    expect(result.transaction.gasless).toBeUndefined();
    expect(result.transaction.transaction.length).toBeGreaterThan(0);
  });
});

describe('Approval endpoint and refundAddress for existing quote types', () => {
  const swiftRoute = {
    fromToken: BLINK_TOKENS.usdcBase,
    fromChain: 'base',
    toToken: BLINK_TOKENS.usdcSolana,
    toChain: 'solana',
    amountIn64: '5000000',
    slippageBps: 'auto' as const,
  };

  // Test 43: one answer for every quote type - the forwarder for the classic routes
  it('Test 43: /approval names the forwarder for SWIFT and nothing for native or non-EVM inputs', async () => {
    const swift = await fetchQuote({ ...swiftRoute, swift: true });
    expect(swift.type).toBe('SWIFT');
    const approval = await postJsonRaw('/approval', { quote: swift, walletAddress: ADDRESSES.evm });
    expect(approval.status).toBe(200);
    if (!swift.gasless) {
      expect(approval.data.required).toBe(true);
      expect(approval.data.spender.toLowerCase()).toBe(sdkAddresses.MAYAN_FORWARDER_CONTRACT.toLowerCase());
      expect(approval.data.amount).toBe(String(swift.effectiveAmountIn64));
      expect(approval.data.transactions.length === 0).toBe(approval.data.allowanceEnough);
    }

    const native = await fetchQuote({
      ...swiftRoute,
      fromToken: '0x0000000000000000000000000000000000000000',
      amountIn64: '5000000000000000',
      swift: true,
    });
    const nativeApproval = await postJsonRaw('/approval', { quote: native, walletAddress: ADDRESSES.evm });
    expect(nativeApproval.data).toEqual({ success: true, required: false });

    const fromSolana = await fetchQuote({
      fromToken: BLINK_TOKENS.usdcSolana,
      fromChain: 'solana',
      toToken: BLINK_TOKENS.usdcBase,
      toChain: 'base',
      amountIn64: '5000000',
      swift: true,
    });
    const solanaApproval = await postJsonRaw('/approval', { quote: fromSolana, walletAddress: ADDRESSES.solana });
    expect(solanaApproval.data).toEqual({ success: true, required: false });

    const missingWallet = await postJsonRaw('/approval', { quote: swift });
    expect(missingWallet.status).toBe(400);
    const tampered = await postJsonRaw('/approval', { quote: { ...swift, expectedAmountOut: 1 }, walletAddress: ADDRESSES.evm });
    expect(tampered.status).toBe(401);
  });

  // Test 44: refundAddress is the new name of swiftRefundAddress and knows every quote type
  it('Test 44: refundAddress follows the quote type rules', async () => {
    const swift = await fetchQuote({ ...swiftRoute, swift: true });
    expect(swift.type).toBe('SWIFT');
    const params = {
      swapperAddress: ADDRESSES.evm,
      destinationAddress: ADDRESSES.solana,
      signerChainId: CHAIN_IDS.base,
    };

    const swiftResult = await buildTransactionRaw(swift, { ...params, refundAddress: OTHER_EVM_ADDRESS });
    if (swift.gasless) {
      expect(swiftResult.status).toBe(400);
      expect(swiftResult.data.error).toContain('must equal swapperAddress');
    } else {
      expect(swiftResult.data.success).toBe(true);
    }

    // The two spellings must agree when both are sent
    const conflicting = await buildTransactionRaw(swift, {
      ...params,
      refundAddress: OTHER_EVM_ADDRESS,
      swiftRefundAddress: ADDRESSES.evm,
    });
    expect(conflicting.status).toBe(400);
    expect(conflicting.data.error).toContain('do not match');

    // MCTP refunds to the destination wallet and nowhere else
    const mctp = await fetchQuote({ ...swiftRoute, mctp: true });
    expect(mctp.type).toBe('MCTP');
    const mctpOther = await buildTransactionRaw(mctp, { ...params, refundAddress: OTHER_EVM_ADDRESS });
    expect(mctpOther.status).toBe(400);
    expect(mctpOther.data.error).toContain('can only refund to the destination address');
    const mctpDestination = await buildTransactionRaw(mctp, { ...params, refundAddress: ADDRESSES.solana });
    expect(mctpDestination.data.success).toBe(true);
  });
});
