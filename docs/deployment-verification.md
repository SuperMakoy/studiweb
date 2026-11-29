# Deployment isolation verification

This document records the verification procedure for the STUDI adviser-demo branch.

- Preserve the official production project and `main` branch.
- Retire redundant project-level Git connections without deleting application data.
- Use this documentation-only commit to check automatic Preview deployments after connection cleanup.
- Confirm the official project receives the commit and verify no redundant projects receive it.
- Smoke-test the official production URL and the adviser-demo Preview.
- Separate test and production backend resources before implementing file-storage changes.

A successful build alone does not establish backend isolation or prove that every redundant integration has been removed. Verify the corresponding deployment dashboards before closing the audit.

## Second consolidation checkpoint — 2026-11-29

The project owner reports that all seven identified redundant project-level Git connections are disconnected. The official Vercel project is retained. This is a user-confirmed cleanup, not an exhaustive independent audit.

The prior adviser-demo implementation at `ad46b38` passed a user-observed keyless backend diagnostic and student quiz workflow, with records observed in the testing Firestore project. Negative authorization tests, older Preview retirement, and a fresh deployment verification remain pending.

This change is documentation only. Do not promote this branch to production until the production backend identity and configuration have been separately prepared and tested.
