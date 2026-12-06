# Load test

`load-test.js` drives the busiest journeys at a steady rate, each as its own k6 scenario:

| Scenario   | What one iteration does                                                     |
| ---------- | --------------------------------------------------------------------------- |
| `checkins` | A member's pass is scanned at the kiosk; if let in, the member checks out   |
| `bookings` | A member books a random class session, then cancels the booking             |
| `logins`   | A member signs in with a one-time code, then signs out                      |
| `webhooks` | Razorpay sends a signed payment notification                                |
| `home`     | The member app's home screen: my gyms, pass, upcoming sessions, my bookings |

It passes when p95 response time is under 300 ms, under 0.1% of requests fail and over 99.9% of checks pass
(build plan, testing pyramid).

## Profiles (requests per minute)

| `PROFILE` | Length | Check-ins | Bookings | Sign-ins | Payment notifications | Home screens |
| --------- | ------ | --------- | -------- | -------- | --------------------- | ------------ |
| `smoke`   | 20 s   | 60        | 30       | 12       | 12                    | 60           |
| `pilot`   | 5 min  | 600       | 120      | 60       | 30                    | 600          |
| `peak`    | 10 min | 100,000   | 20,000   | 5,000    | 5,000                 | 50,000       |

`peak` is twice the design point of 50,000 check-ins a minute (product plan). The other journeys' shares of
that traffic are assumptions; change any rate with `CHECKINS_PER_MIN`, `BOOKINGS_PER_MIN`, `LOGINS_PER_MIN`,
`WEBHOOKS_PER_MIN` or `HOME_PER_MIN`.

CI runs the `smoke` profile against a test API (`apps/api/test/load.e2e.test.ts`), so the script keeps up
with the API.

## Running it on staging

The test needs the demo gym and test sign-in numbers. Staging allows both; production refuses them.

1. Pick a 6-digit code and list the first 50 demo members with a running membership as test numbers:
   ```sh
   node -e 'const p=[];for(let i=0;p.length<50;i++) if(i%10<7) p.push(`+9199100${String(i+1).padStart(5,"0")}:CODE`);console.log(p.join(","))'
   ```
   Add them to `OTP_TEST_NUMBERS` in the staging app secret, after the synthetic check's own number.
2. In `infra/terraform/envs/staging/terraform.tfvars`, set `load_generator_ips` to the public address of
   the machine running k6, and `terraform apply`. While it is set, the firewall's per-address limit is lifted
   for everyone on staging, the app's request limits are lifted for that address, and a phone may ask for
   any number of sign-in codes.
3. Reload the demo gym (Actions > Deploy > Run workflow > `seed-demo`). It prints a fresh kiosk token and
   creates the next two weeks of class sessions.
4. Run, from the machine in step 2:
   ```sh
   docker run --rm -i -e BASE_URL=https://api.<staging zone> -e PROFILE=peak -e LOAD_OTP=<CODE> \
     -e KIOSK_TOKEN=<token from step 3> -e WEBHOOK_SECRET=<RAZORPAY_WEBHOOK_SECRET of staging> \
     grafana/k6:2.3.0 run - < infra/load/load-test.js
   ```
   Watch the API dashboard in Grafana while it runs. Staging is sized small (one or two API tasks); for a
   true `peak` result, scale it to production's size first.
5. Afterwards, empty `load_generator_ips` and `terraform apply` again. Remove the 50 test numbers from the
   secret.

## Results

| Date       | Where                                            | Profile                  | Requests/s | p95     | Failed |
| ---------- | ------------------------------------------------ | ------------------------ | ---------- | ------- | ------ |
| 2026-12-06 | Laptop, one API process, local Postgres + Valkey | `pilot`                  | 60         | 16.6 ms | 0%     |
| 2026-12-06 | Laptop, one API process, local Postgres + Valkey | 20× `pilot` (20 s burst) | 1,120      | 10.1 ms | 0%     |
