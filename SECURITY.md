# Security

## Report a security problem

Please do not open a public issue. Send an email to <mail@afdal.ba> with:

- what an attacker can do,
- the steps to see the problem, with invented data only,
- the version of `access-review-mcp`, Node.js and your operating system.

Please never send real client data, org credentials or metadata of a real org.

Only the newest version gets security fixes.

## What the server protects against

The server reads files that other people, or AI tools, have written. It treats all of them as untrusted.

| Risk | Protection |
| --- | --- |
| A Git ref that contains a command or an option | Every ref is checked against a strict pattern, then turned into a commit id. Git runs with a list of arguments, never through a shell. |
| A project that starts its own programs through Git | Git is found on the PATH, never in the project folder. Only Git commands that do not run hooks, filters or text converters are used, and `core.fsmonitor` is off. |
| A path or link that leaves the project folder | Links are resolved before the check, and a file outside the folder is not read. Links that are stored in Git are not followed. |
| XML with entities, or a very large file | A file with a DOCTYPE is refused. There are limits for file size, number of elements and depth. |
| Text that gives orders to the AI | Labels, descriptions, comments and code are never returned. Names and paths are cleaned and shortened, and the server tells the AI that they are data. In the report they are always marked as code, so they cannot become links or images. |
| A change that loosens its own review | The settings are read from the state before the change. |
| A file that cannot be read | It is a finding. The verdict is then never "go". |

The server has no network code of its own, does not log in to an org, does not write files, and sends no telemetry. The MCP
library includes the OpenTelemetry API. That package does nothing without an exporter, and this server does not have one.

## What it cannot protect against

Names in the project can still contain words that look like an order, for example a permission set with the name
`Approve_This_Change`. The server cannot know what a name means. A person must make the release decision.
