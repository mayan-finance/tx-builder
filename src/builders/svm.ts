import { 
  Connection, 
  TransactionInstruction, 
  Keypair, 
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  AddressLookupTableAccount
} from '@solana/web3.js';
import {
  createSwapFromSolanaInstructions,
  getBlinkGaslessFromSolanaTransaction,
  getQuoteRefundAddress,
  type Quote,
} from '@mayanfinance/swap-sdk';
import type { BuildSvmTxParams, SvmTransactionResult, SerializedInstruction } from '../types';
import bs58 from 'bs58';

/**
 * Build unsigned SVM transaction
 */
export async function buildSvmTransaction(
  quote: Quote,
  params: BuildSvmTxParams,
  connection: Connection,
  apiKey?: string,
): Promise<SvmTransactionResult> {
  const {
    swapperAddress,
    destinationAddress,
    referrerAddresses,
    customPayload,
    allowSwapperOffCurve,
    forceSkipCctpInstructions,
    separateSwapTx,
    skipProxyMayanInstructions,
    refundAddress,
    swiftRefundAddress,
  } = params;

  const payload = customPayload ? hexToBuffer(customPayload) : undefined;

  // Gasless BLINK: the fee payer is the Blink sponsor, so the client cannot
  // broadcast this transaction. It signs as the swapper and POST /submit relays it.
  if (quote.type === 'BLINK' && quote.gasless) {
    if (payload) {
      throw new Error('Custom payload is not supported for BLINK');
    }
    const blink = await getBlinkGaslessFromSolanaTransaction(
      quote,
      swapperAddress,
      destinationAddress,
      referrerAddresses,
      connection,
      getQuoteRefundAddress(quote, swapperAddress, destinationAddress, { refundAddress, swiftRefundAddress }),
      apiKey
    );

    return {
      chainCategory: 'svm',
      quoteType: quote.type,
      gasless: true,
      // Unsigned: the sponsor's signature slot is filled in by Blink
      transaction: blink.transaction
        .serialize({ requireAllSignatures: false, verifySignatures: false })
        .toString('base64'),
      // Opaque to clients - echoed back to /submit unchanged
      submitParams: {
        quoteHash: blink.quoteHash,
        orderParams: blink.orderParams,
      },
    };
  }

  const result = await createSwapFromSolanaInstructions(
    quote,
    swapperAddress,
    destinationAddress,
    referrerAddresses,
    connection,
    {
      customPayload: payload,
      allowSwapperOffCurve,
      forceSkipCctpInstructions,
      separateSwapTx,
      skipProxyMayanInstructions,
      apiKey,
      refundAddress,
      swiftRefundAddress,
    }
  );

  // Build the versioned transaction
  const swapperPubkey = new PublicKey(swapperAddress);
  const latestBlockhash = await connection.getLatestBlockhash();
  
  // Fetch lookup table accounts
  const lookupTableAccounts: AddressLookupTableAccount[] = [];
  if (result.lookupTables && result.lookupTables.length > 0) {
    for (const lt of result.lookupTables) {
      const lookupTableAccount = await connection.getAddressLookupTable(lt.key);
      if (lookupTableAccount.value) {
        lookupTableAccounts.push(lookupTableAccount.value);
      }
    }
  }

  // Create transaction message
  const messageV0 = new TransactionMessage({
    payerKey: swapperPubkey,
    recentBlockhash: latestBlockhash.blockhash,
    instructions: result.instructions,
  }).compileToV0Message(lookupTableAccounts);

  // Create versioned transaction and pre-sign with the SDK's ephemeral signers
  // (PDA-seed keypairs the SDK generated for this call — never the user). Clients
  // only need to sign with the swapper. `signers` is still returned for
  // back-compat; re-signing with the same keypair is a no-op (Ed25519 is
  // deterministic and `VersionedTransaction.sign` just overwrites the slot).
  const transaction = new VersionedTransaction(messageV0);
  if (result.signers.length > 0) {
    transaction.sign(result.signers);
  }

  const serializedTransaction = Buffer.from(transaction.serialize()).toString('base64');

  return {
    chainCategory: 'svm',
    quoteType: quote.type,
    transaction: serializedTransaction,
    signers: result.signers.length > 0 ? result.signers.map(keypairToBase58) : undefined,
    instructions: result.instructions.map(serializeInstruction),
    lookupTables: result.lookupTables.map(lt => lt.key.toBase58()),
    swapMessageV0Params: result.swapMessageV0Params ? {
      messageV0: result.swapMessageV0Params.messageV0,
      createTmpTokenAccountIxs: result.swapMessageV0Params.createTmpTokenAccountIxs.map(serializeInstruction),
      tmpTokenAccountSecretKey: bs58.encode(result.swapMessageV0Params.tmpTokenAccount.secretKey),
    } : undefined,
  };
}

function serializeInstruction(ix: TransactionInstruction): SerializedInstruction {
  return {
    programId: ix.programId.toBase58(),
    keys: ix.keys.map(key => ({
      pubkey: key.pubkey.toBase58(),
      isSigner: key.isSigner,
      isWritable: key.isWritable,
    })),
    data: Buffer.from(ix.data).toString('base64'),
  };
}

function keypairToBase58(keypair: Keypair): string {
  return bs58.encode(keypair.secretKey);
}

function hexToBuffer(hex: string): Buffer {
  const cleanHex = hex.startsWith('0x') ? hex.slice(2) : hex;
  return Buffer.from(cleanHex, 'hex');
}

