import { generateMnemonic as _generate, validateMnemonic, mnemonicToEntropy } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { deriveKey, generateSalt } from './kdf.js'

// Generates a random 12-word BIP39 recovery phrase (128 bits of entropy).
export function generateMnemonic() {
  return _generate(wordlist, 128)
}

// Returns true if the phrase is a valid BIP39 mnemonic.
export function isMnemonicValid(phrase) {
  return validateMnemonic(phrase.trim().toLowerCase(), wordlist)
}

// Derives a 256-bit key from a recovery phrase, using a fixed application
// salt so that the same phrase always produces the same key for this app.
// The per-user salt is stored in the recovery_phrases table alongside the
// encrypted master key so it can be fetched during account recovery.
export async function deriveKeyFromMnemonic(phrase, salt) {
  const entropy = mnemonicToEntropy(phrase.trim().toLowerCase(), wordlist)
  return deriveKey(entropy, salt)
}

// Generates a salt and derives the key for a brand-new recovery phrase.
// Returns both so the caller can store the salt in the database.
export async function setupRecoveryKey(phrase) {
  const salt = generateSalt()
  const key = await deriveKeyFromMnemonic(phrase, salt)
  return { key, salt }
}
