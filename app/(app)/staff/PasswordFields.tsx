export const PW_ERRORS: Record<string, string> = {
  current: "The current password is not right.",
  short: "The new password needs at least 8 characters.",
  match: "The two new passwords are not the same.",
  same: "Choose a password different from the one you were given.",
};

export function PasswordFields() {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="label">Current password</span>
        <input className="input" name="current" type="password" required autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </label>
      <label className="block">
        <span className="label">New password (8+ characters)</span>
        <input className="input" name="next" type="password" required minLength={8} autoComplete="new-password" />
      </label>
      <label className="block">
        <span className="label">New password again</span>
        <input className="input" name="again" type="password" required minLength={8} autoComplete="new-password" />
      </label>
    </div>
  );
}
