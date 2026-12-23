// react-native-web's Alert is a no-op, so use the browser's dialogs.
export function confirm(title: string, message: string): Promise<boolean> {
  return Promise.resolve(window.confirm(`${title}\n\n${message}`));
}

export function notify(title: string, message: string): void {
  window.alert(`${title}\n\n${message}`);
}
