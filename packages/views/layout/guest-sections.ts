// Keep the command palette and dashboard guard on the same guest policy.
export const GUEST_SECTIONS: ReadonlySet<string> = new Set([
  "workbench", "inbox", "my-issues", "issues", "projects", "settings",
]);
