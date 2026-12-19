# Verify private vulnerability reporting

This runbook is for the repository owner. Verify the outside reporter's path and the maintainer's receipt before listing a channel as verified in [SECURITY.md](../SECURITY.md). Use only a clearly labeled synthetic intake test. Keep the test's contents, report link, and account details in private owner records.

## Choose the route

- **GitHub private vulnerability reporting** is available for public repositories. As an administrator, open the repository's **Settings → Advanced Security** and enable **Private vulnerability reporting** if it is off. Confirm who monitors advisory notifications. [GitHub configuration guide](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository)
- **A monitored private intake** can be used while the repository is private or where GitHub reporting is unavailable. The owner chooses an approved contact address or private form and confirms who monitors it. A contact intended for outside reporters must accept messages from outside the project.

Use the route that fits the repository's intended visibility.

## Verify delivery

1. Coordinate a test with the receiving maintainer. For GitHub, use a signed-in reporter account with no repository administration or security role. Confirm the reporter can open **Security → Advisories → Report a vulnerability**. For a monitored private intake, use an outside sender to verify the published address or form accepts the message.
2. Send an agreed harmless message titled `Synthetic intake test - no vulnerability`. State that the purpose is to verify private delivery. Keep real findings, credentials, paths, and attachments out of the test.
3. Have the maintainer confirm that the actual message arrived in private triage and acknowledge it through the selected channel. Confirm the test has no public issue or advisory. Close the test without publishing it.
4. Record the verified route, date, external access result, maintainer acknowledgment, and private closure in the owner's records. Update [SECURITY.md](../SECURITY.md) with the verified route or approved contact. Keep the public evidence summary limited to the route, date, and outcome.

An enabled setting shows configuration only. A visible reporter form shows access only. The route passes verification when a maintainer receives the test privately and the sender receives an acknowledgment. Repeat the check if the route or its monitoring changes.

## Current verification status

On 2026-12-19, the unauthenticated GitHub repository and private-reporting status endpoints returned HTTP 404. The advisory pages also returned HTTP 404. Those responses cannot establish whether the repository is private, inaccessible, or whether private reporting is enabled. Owner-side configuration and an outside-reporter intake test remain pending. Ktether currently lists no supported releases.
