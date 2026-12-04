import { Contract, type JsonRpcProvider } from 'ethers';
import {
  getEvmSwapApproval,
  getEvmSwapPermitParams,
  getErc20ApproveTxs,
  getEvmChainIdByName,
  type Quote,
} from '@mayanfinance/swap-sdk';
import type { ApprovalResponse, PermitParamsResponse, PermitTypedDataDomain } from '../types';
import { PermitTypes } from '../types';

const ERC20_ALLOWANCE_ABI = ['function allowance(address owner, address spender) view returns (uint256)'];

/**
 * What `walletAddress` must approve before swapping the quote from an EVM chain.
 *
 * The contract that pulls the input token depends on the route - the Mayan
 * forwarder, a gasless Swift contract, Blink's escrow or router, or Permit2 -
 * so the SDK works it out and clients never have to know which one it is.
 * `provider` must be on the quote's source chain. `apiKey` is the client's key,
 * which the SDK sends along when it asks Blink about a BLINK order.
 */
export async function getApproval(
  quote: Quote,
  walletAddress: string,
  provider: JsonRpcProvider,
  allowBlinkEvmDirectTransfer: boolean,
  apiKey?: string
): Promise<ApprovalResponse> {
  const approval = await getEvmSwapApproval(quote, walletAddress, provider, { allowBlinkEvmDirectTransfer, apiKey });
  if (!approval) {
    return { success: true, required: false };
  }

  const token = new Contract(approval.token, ERC20_ALLOWANCE_ABI, provider);
  const allowance: bigint = await token.allowance(walletAddress, approval.spender);
  const allowanceEnough = allowance >= approval.amount;

  const approveTxs = allowanceEnough
    ? []
    : await getErc20ApproveTxs(
        quote.fromChain,
        approval.token,
        walletAddress,
        approval.spender,
        approval.approveAmount,
        provider
      );
  const chainId = getEvmChainIdByName(quote.fromChain);

  return {
    success: true,
    required: true,
    token: approval.token,
    spender: approval.spender,
    amount: approval.amount.toString(),
    approveAmount: approval.approveAmount.toString(),
    allowanceEnough,
    transactions: approveTxs.map((tx) => ({
      to: String(tx.to),
      data: String(tx.data),
      value: String(tx.value ?? '0x0'),
      chainId,
    })),
  };
}

/**
 * EIP-2612 permit typed data for a BLINK quote.
 *
 * A BLINK deposit is not pulled by the Mayan forwarder: the permit names
 * Blink's router, or Permit2 (for an unlimited amount) when the order is
 * gasless. No permit is required when the deposit spends no allowance (native
 * input, direct transfer).
 *
 * A deposit the wallet sends itself always gets its permit, whatever the
 * current allowance, exactly as for the quote types pulled by the forwarder:
 * clients written for those read `permitParams` unconditionally. A gasless
 * order gets none once Permit2 holds its allowance, since running a permit
 * that is not needed costs the relayer gas the quote did not price.
 */
export async function getBlinkPermitParams(
  quote: Quote,
  walletAddress: string,
  deadline: string,
  provider: JsonRpcProvider,
  allowBlinkEvmDirectTransfer: boolean,
  apiKey?: string
): Promise<PermitParamsResponse> {
  const options = { allowBlinkEvmDirectTransfer, apiKey };

  const approval = await getEvmSwapApproval(quote, walletAddress, provider, options);
  if (!approval) {
    return { success: true, required: false };
  }
  if (quote.gasless) {
    const token = new Contract(approval.token, ERC20_ALLOWANCE_ABI, provider);
    const allowance: bigint = await token.allowance(walletAddress, approval.spender);
    if (allowance >= approval.amount) {
      return { success: true, required: false };
    }
  }

  const permitParams = await getEvmSwapPermitParams(quote, walletAddress, provider, Number(deadline), options);
  if (!permitParams) {
    throw new Error('Token does not support permit');
  }

  return {
    success: true,
    required: true,
    permitParams: {
      domain: permitParams.domain as PermitTypedDataDomain,
      types: PermitTypes,
      value: permitParams.value,
    },
  };
}
