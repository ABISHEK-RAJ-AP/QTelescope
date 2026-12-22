# Reservations, quotas and metering

An optional module, hidden by default. Turn on: Settings → Workspace → Optional modules. The page
reloads and **Reservations** appears in the sidebar. The switch is per browser; API permissions still apply.

To show it: open the page, press **Add sample bookings** (removable afterwards), then set rules,
device settings, limits and a rate card under **Setup**.

What it does not do:
- A booking is a record here. It does not lock the device at the provider.
- Booking rules and booked-hour limits are enforced. Job and QPU-second limits only warn.
- Cost is an estimate from your rate card, not a provider invoice.
- Not built: waitlist, email or chat notices to approvers, multi-step approval.
- Bookings and rules are stored in files under `data/`; move them to the database before real use.
