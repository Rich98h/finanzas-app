// In-memory master key store. The key is intentionally ephemeral:
// it exists only while the tab is open and is cleared on logout or refresh.
// Never persist this key to localStorage, sessionStorage, or cookies.

let masterKey = null

export function setMasterKey(key) {
  masterKey = key
}

export function getMasterKey() {
  return masterKey
}

export function clearMasterKey() {
  masterKey = null
}

export function isUnlocked() {
  return masterKey !== null
}
