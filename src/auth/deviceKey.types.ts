export interface Account {
  userId: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  /** base64url X25519 public key. */
  publicKey: string;
}

/** What "remember me" keeps in localStorage: the account and its secret key, encrypted with the device key. */
export interface StoredDeviceAccount {
  account: Account;
  iv: string;
  blob: string;
}
