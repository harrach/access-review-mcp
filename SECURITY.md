# Security

## Report a security problem

Do not open a public issue. Send an email to <security@afdal.ba> with this data:

- the damage that an attacker can cause
- the steps to show the problem, with fictional data only
- the versions of `access-review-mcp` and Node.js, and your operating system.

Do not send client data, org credentials or metadata from a real org.

Only the newest version gets security fixes.

## Protection in the server

Other persons, or AI tools, write the files that the server reads. The server does not trust these files.

| Risk | Protection |
| --- | --- |
| A Git ref contains a command or an option. | The server compares each ref with a strict pattern and changes it into a commit id. It starts Git with a list of arguments, not through a shell. |
| A project uses Git to start its own programs. | The server finds Git on the PATH, not in the project folder. It uses only Git commands that do not start hooks, filters or text converters. It sets `core.fsmonitor` to off. |
| A path or link goes out of the project folder. | The server resolves each link before the check. It does not read a file that is not in the folder. It does not follow links that are stored in Git. |
| An XML file contains entities, or a file is very large. | The server refuses a file with a DOCTYPE. There are limits for the file size, the number of elements and the depth. |
| Text in the project gives instructions to the AI. | The server does not return labels, descriptions, comments or code. It cleans names and paths and makes them shorter. It tells the AI that they are data. The report always shows them as code. Thus, they cannot become links or images. |
| A change makes its own review less strict. | The server reads the settings from the state before the change. |
| The server cannot read a file. | The file is a finding. Thus, the verdict is not "go". |

The server has no network code of its own. It does not log in to an org, write files or send telemetry. The MCP library
includes the OpenTelemetry API. This package does nothing without an exporter, and the server does not have an exporter.

## Remaining risk

`npx` is a part of npm, not of the server. It reads the file `.npmrc` and the folder `node_modules` of the project where it
starts. Thus, a project can make `npx` start different code in place of the server. For CI, and for projects that you do
not trust, install the server with `npm install --global`. Refer to "Setup" in the [README](README.md#setup).

Names in the project can contain words that look like an instruction. An example is a permission set with the name
`Approve_This_Change`. The server cannot know the meaning of a name. A person must make the release decision.
