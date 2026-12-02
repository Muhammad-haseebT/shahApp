# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: negative-control.spec.ts >> negative-control: VITE_BACKEND_MODE=supabase attempts a request to supabase.co
- Location: e2e\negative-control.spec.ts:3:1

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 0
Received:   0

Call Log:
- Timeout 10000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [ref=e6]:
  - generic [ref=e7]:
    - generic [ref=e8]:
      - generic [ref=e9]: WED - 02 DEC
      - generic [ref=e13]:
        - 'generic "Sync status: Local mode" [ref=e14]': Local mode
        - button "Open Settings" [ref=e20] [cursor=pointer]
    - generic [ref=e24]:
      - paragraph [ref=e25]: Good afternoon,
      - heading "Kazmi Eggs Traders" [level=1] [ref=e26]
      - paragraph [ref=e27]: Here is your business today
    - generic [ref=e28]:
      - button "Today's Sale PKR 0" [ref=e29] [cursor=pointer]:
        - generic [ref=e31]: Today's Sale
        - generic [ref=e37]: PKR 0
      - button "Today's Purchase PKR 0" [ref=e38] [cursor=pointer]:
        - generic [ref=e40]: Today's Purchase
        - generic [ref=e46]: PKR 0
      - button "Today's Expense PKR 0" [ref=e47] [cursor=pointer]:
        - generic [ref=e49]: Today's Expense
        - generic [ref=e55]: PKR 0
      - button "Total Receivable PKR 0 Positive balances" [ref=e56] [cursor=pointer]:
        - generic [ref=e58]: Total Receivable
        - generic [ref=e64]: PKR 0
        - generic [ref=e65]: Positive balances
    - button "Total Payable PKR 0 Positive balances" [ref=e66] [cursor=pointer]:
      - generic [ref=e68]: Total Payable
      - generic [ref=e74]: PKR 0
      - generic [ref=e75]: Positive balances
    - button "Today's rate Set rate Sale tray / piece — tap to update" [ref=e78] [cursor=pointer]:
      - generic [ref=e80]: Today's rate
      - generic [ref=e85]: Set rate
      - generic [ref=e86]: Sale tray / piece — tap to update
    - generic [ref=e87]:
      - heading "Quick actions" [level=2] [ref=e90]
      - generic [ref=e91]:
        - button "New Sale" [ref=e92] [cursor=pointer]
        - button "Purchase" [ref=e93] [cursor=pointer]
        - button "Expense" [ref=e94] [cursor=pointer]
        - button "Estimate" [ref=e95] [cursor=pointer]
    - generic [ref=e96]:
      - heading "Recent transactions" [level=2] [ref=e99]
      - generic [ref=e100]: No transactions yet.
  - navigation [ref=e101]:
    - button "Home" [ref=e102] [cursor=pointer]
    - button "Sale" [ref=e107] [cursor=pointer]
    - button "Stock" [ref=e111] [cursor=pointer]
    - button "Ledger" [ref=e117] [cursor=pointer]
    - button "Reports" [ref=e121] [cursor=pointer]
```

# Test source

```ts
  1  | import { expect, test } from '@playwright/test';
  2  | 
  3  | test('negative-control: VITE_BACKEND_MODE=supabase attempts a request to supabase.co', async ({ page }) => {
  4  |   const supabaseRequests: string[] = [];
  5  |   page.on('request', (req) => {
  6  |     if (req.url().includes('supabase.co')) {
  7  |       supabaseRequests.push(req.url());
  8  |     }
  9  |   });
  10 | 
  11 |   await page.goto('/login');
  12 |   await page.getByLabel(/email/i).fill('test@example.com');
  13 |   await page.getByRole('textbox', { name: 'Password' }).fill('password123');
  14 |   await page.getByRole('button', { name: /sign in|login/i }).click();
  15 | 
> 16 |   await expect.poll(() => supabaseRequests.length, { timeout: 10000 }).toBeGreaterThan(0);
     |                                                                        ^ Error: expect(received).toBeGreaterThan(expected)
  17 | });
  18 | 
```