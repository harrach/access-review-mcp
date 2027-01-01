# access-review-mcp

An MCP server that examines access changes in Salesforce projects before a release.

It compares two Git states of your project and answers three questions:

- **Who gets access to what?**
- **How large is the risk?**
- **Is the change ready for release?**

Use this server when many people, or AI tools, change permission sets and profiles. A small change in one XML file can
open all records to all users. It is easy to miss such a change in a normal code review.

- **Same input, same result.** Fixed rules make the decision. The server does not call an AI model.
- **Local and read-only.** The server does not log in to an org. It makes no network calls and sends no telemetry. It
  does not change your files. Only `npx`, which starts the server, connects to npm.
- **Groups and muting.** The server compares the access that users really get, not only the lines in a file.

## Tools

| Tool | Function |
| --- | --- |
| `review_access_changes` | Lists the new access. Each finding has a severity, file, line, reason and fix. By default, the list contains the 100 most severe findings. |
| `explain_access` | Shows the access that one permission set, group, muting permission set or profile gives. It uses only the files. |
| `release_report` | Writes a short report with a verdict: go, go with fixes, or no-go. |

A finding is one result of a [rule](#rules).

By default, `review_access_changes` and `release_report` compare your files on disk with `HEAD`. You can also compare two
branches, tags or commits. The comparison starts at the commit where your branch started. Thus, the result does not
include newer work on the other branch.

## Sample report

The [sample project](examples/nonprofit) is for Tall Pines Community Kitchen, a nonprofit that does not exist. The name
of its change is "Give the kitchen team what it needs". This is the complete report:

> # Access review: no-go
>
> At least one finding is critical. Do not release this change before it is fixed. Some changed files were not checked. Review them by hand.
>
> Compared `feature/kitchen-team` (3cd86a5) with `main` (602c53e). Changed access files: 6.
>
> | Critical | High | Medium | Low | Info |
> | --- | --- | --- | --- | --- |
> | 2 | 3 | 1 | 1 | 0 |
>
> ## Stops the release
>
> 1. **critical GST-01** Profile `Tall Pines Website Profile`: `Volunteer_Shift__c: create`
>    - Where: `force-app/main/default/profiles/Tall Pines Website Profile.profile-meta.xml:5`
>    - Why: Guest users are not logged in. Anyone on the internet can use this access.
>    - Fix: Remove it from the guest profile. If a public form needs it, let a person with security knowledge confirm it.
> 2. **critical SYS-01** Permission set `Volunteer_Coordinator`: `ViewAllData`
>    - Where: `force-app/main/default/permissionsets/Volunteer_Coordinator.permissionset-meta.xml:41`
>    - Why: With this permission, a user can see every record.
>    - Fix: Remove it. Give access to the single objects or tasks that people need instead.
>    - Also through: `Kitchen_Team`
>
> ## Fix or confirm
>
> 3. **high APX-01** Apex class `DonationReceiptService`: `all records, without sharing rules`
>    - Where: `force-app/main/default/classes/DonationReceiptService.cls:2`
>    - Why: The class was not `without sharing` before. Its code can reach records that the user is not allowed to see.
>    - Fix: Use `with sharing`. If the class must see all records, keep it small and write down why.
> 4. **high FLD-01** Permission set `Volunteer_Coordinator`: `Contact.Kitchen_Notes__c: read`
>    - Where: `force-app/main/default/permissionsets/Volunteer_Coordinator.permissionset-meta.xml:6`
>    - Why: The field is sensitive: its own data classification says so.
>    - Fix: Give access only to the people who work with this data, in a separate permission set.
>    - Also through: `Kitchen_Team`
> 5. **high OWD-02** Object `Donation__c`: `default access for internal users: Read`
>    - Where: `force-app/main/default/objects/Donation__c/Donation__c.object-meta.xml:11`
>    - Why: The default access for internal users changes from `Private` to `Read`. It applies to all records.
>    - Fix: Set sharingModel back, and open single records with sharing rules.
> 6. **medium OBJ-02** Permission set group `Kitchen_Team`: `Donation__c: delete`
>    - Where: `force-app/main/default/mutingpermissionsets/Kitchen_Team_Muting.mutingpermissionset-meta.xml`
>    - Why: The access was muted by `Kitchen_Team_Muting` before. Now it is active again. Users can delete records of this object.
>    - Fix: Mute this access again, or confirm that everybody in the group needs it.
>
> Low and info findings that are not listed here: 1 and 0. Use `review_access_changes` to see all of them.
>
> ## Not checked: review by hand
>
> - Restriction rule: `force-app/main/default/restrictionRules/Own_Donations.rule-meta.xml`
>
> ## Limits
>
> - This review sees only the files in the project. It does not see who has a permission set, group or profile.
> - It does not see changes that somebody made directly in the org.
> - Retrieved profiles can be incomplete: they contain only entries for the components that were retrieved with them.
> - It checks access only. It does not check the quality of Apex, LWC or Flow.
> - The verdict is advice. A person must make the decision.

The change also adds a permission set with View All to the group. The report does not show this access, because the group
mutes it.

To make this report, run `npm run example`.

## Setup

You must have [Node.js](https://nodejs.org) 22 or later, and Git.

You do not need to install the server. The command `npx` gets it from npm and starts it. At each start, `npx` connects to
npm and uses the newest version. To use one fixed version, write for example `access-review-mcp@0.1.3` in place of
`access-review-mcp`.

`npx` also uses the npm settings and packages of the project where it starts. Thus, a project can replace the server with
its own code. If you do not trust all changes in a project, install the server:

```sh
npm install --global access-review-mcp@0.1.3
```

Then change the examples that follow:

- In a command, write `access-review-mcp` in place of `npx -y access-review-mcp`.
- In the configuration file of a client, set `command` to `"access-review-mcp"`, and remove `"-y"` and
  `"access-review-mcp"` from `args`.
- In the form of Agentforce Vibes, set **Command** to `access-review-mcp`, and remove `-y access-review-mcp` from
  **Arguments**.

The installed server starts without a connection to npm. To get a new version, run the install command again with the new
version number.

### Claude Code

1. Run this command one time. It adds the server for all your projects. Keep the quotation marks. Without them, PowerShell
   removes `--` and the command fails.

   ```sh
   claude mcp add --scope user access-review "--" npx -y access-review-mcp
   ```

2. Open Claude Code in your Salesforce project. The server examines the folder where you open Claude Code.
3. Type `/mcp`. The list shows `access-review` as connected.
4. Give Claude an instruction, for example: _"Use access-review to write a release report for this branch against
   origin/main."_

### Codex

1. Run this command one time. It adds the server for all your projects.

   ```sh
   codex mcp add access-review -- npx -y access-review-mcp
   ```

2. Open Codex in your Salesforce project. The server examines the folder where you open Codex.
3. Type `/mcp`. The list shows `access-review`.
4. Give Codex an instruction, for example: _"Use access-review to write a release report for this branch against
   origin/main."_

The command writes the server to the file `~/.codex/config.toml`. The Codex CLI, the IDE extension and the ChatGPT desktop
app use this file. If you do not have the CLI, add these lines to the file:

```toml
[mcp_servers.access-review]
command = "npx"
args = ["-y", "access-review-mcp"]
```

### Agentforce Vibes

These steps are for the Agentforce Vibes extension in VS Code, and for Agentforce Vibes IDE in the browser. The labels are
from version 4.48.0 of the extension. They can be different in other versions.

In Agentforce Vibes IDE, the server runs in the cloud. Use the path of the folder in the IDE, not a path on your computer.
To see the path, open a terminal in the project folder of the IDE and run `pwd`.

1. Open your Salesforce project in VS Code or in Agentforce Vibes IDE. The project must be in a Git repository.
2. In the Agentforce Vibes panel, open the **Toolkit** tab.
3. Select **MCP Servers**.
4. Select **Add Server**.
5. Set **Server Type** to **Local Process**.
6. Enter these values in the form. Replace `/path/to/salesforce-project` with the full path of your folder. Do not
   use `~` in the path. On Windows, also use `/` in the path.

   | Field | Value |
   | --- | --- |
   | Name | `access-review` |
   | Command | `npx` |
   | Arguments | `-y access-review-mcp --project /path/to/salesforce-project` |

7. Select **Add Server**. The list shows `access-review` as connected, with 3 tools.
8. Give Agentforce Vibes an instruction, for example: _"Use access-review to write a release report for this branch
   against origin/main."_

The [Salesforce documentation](https://developer.salesforce.com/docs/platform/agentforcevibes/guide/afv-thirdparty-mcp.html)
says that Agentforce Vibes IDE does not support third-party MCP servers. A test of this server in the IDE on
29 December 2026 was successful.

Always set `--project` here. Without it, the server can start in a different folder. If that folder is not in a Git
repository, the server stops.

Agentforce Vibes writes the server to the file `.mcp.json` in your project folder. Thus, do these steps for each project.
The new entry contains your path, which can be wrong for other people. Do not commit this entry.

The form splits the arguments at each space. If your path contains a space, do not use the form. Add the server to
`.mcp.json` in the format for [other MCP clients](#other-mcp-clients). Then select **Trust & run** in the list of servers.

If Agentforce Vibes shows the error `Connection closed`, find the cause:

1. In the terminal of VS Code or the IDE, run this command with your path. If the path contains a space, put the
   path in quotation marks.

   ```sh
   npx -y access-review-mcp --project /path/to/salesforce-project
   ```

2. If the command shows an error, fix the cause. For example, the folder does not exist.
3. If the command shows `is ready`, press Ctrl+C to stop the server.
4. In the list of servers, select **Retry**.

### Other MCP clients

Most clients, for example Claude Desktop and Cursor, use this format:

```json
{
  "mcpServers": {
    "access-review": {
      "command": "npx",
      "args": ["-y", "access-review-mcp", "--project", "/path/to/salesforce-project"]
    }
  }
}
```

Replace `/path/to/salesforce-project` with the full path of your folder. On Windows, also use `/` in the path.

For GitHub Copilot in VS Code, write this format to the file `.mcp.json` in the root folder of your project. Add the lines
`"type": "stdio"` and `"tools": ["*"]` to the entry of the server. Do not use the file `.vscode/mcp.json`. It belongs to a
part of VS Code that Microsoft plans to remove in February 2027. For details, refer to the
[VS Code documentation](https://code.visualstudio.com/docs/copilot/reference/mcp-configuration).

### Project folder

`--project` is the Salesforce project that the server examines. If you do not set `--project`, the server uses the folder
where the client starts it. You can add `--project` to the arguments in each client.

The project must be in a Git repository. If it is not, the server stops, and the client cannot connect to it.
The tools cannot change the project.

## Reports for pull requests

There are two ways to get a report for your pull requests. Use one of them, or both. If you use both, a pull request can
show the report two times.

| | Option 1: AI assistant | Option 2: CI check |
| --- | --- | --- |
| Applies to | Pull requests that you create or review with Claude Code or Codex | All pull requests |
| Always runs | No. The assistant usually obeys the instruction, but this is not certain | Yes |
| Can block a merge | No | Yes, if you set it |
| What you need | The server in Claude Code or Codex, for each person | GitHub Actions, or a different CI system |

The report contains the names of permission sets, fields and files. All people who can read the pull request can read the
report.

### Option 1: an AI assistant writes the report

1. Add the server to [Claude Code](#claude-code) or to [Codex](#codex).
2. Add the text that follows this table to the instruction file of your assistant.
3. Start a new session, so that the assistant reads the file.

| Assistant | File for one project | File for all your projects |
| --- | --- | --- |
| Claude Code | `CLAUDE.md` in your Salesforce project | `~/.claude/CLAUDE.md` |
| Codex | `AGENTS.md` in your Salesforce project | `~/.codex/AGENTS.md` |

```md
## Access review

When you create or review a pull request in a Salesforce project, do these steps:

1. Run `git fetch`.
2. Use the tool `release_report` of the server `access-review`. Set `base` to the target branch, for example
   `origin/main`. Set `head` to the branch of the pull request.
3. If the tool is not available or fails, tell me. Do not write a report yourself.
4. If the verdict is no-go, ask me before you create the pull request.
5. If you create the pull request, put the complete report in its description. Include the limits.
6. If you review the pull request, show me the report.
```

You can change this text. For example, remove step 4 if the assistant must not ask you.

### Option 2: a CI check writes the report

#### GitHub

Copy [github-actions.yml](examples/github-actions.yml) to `.github/workflows/access-review.yml` in your Salesforce
project. For each pull request, the check writes the report as a comment. After each push, it updates this comment.

The report is also in the summary of the workflow run. For a pull request from a fork, the check cannot write a comment.
Then the report is only in the summary.

The check builds the server from the `main` branch of this repository. To use one fixed version, replace `main` in the
file with the full id of a commit.

If the review itself fails, the check fails too. By default, a verdict does not cause the check to fail. To block a merge
because of the verdict, do these steps:

1. In the file, set `FAIL_ON` to `"no-go"` or `"go with fixes"`. The check then fails for this verdict and for a worse
   verdict.
2. In the settings of your GitHub repository, make "Access review" a required check for your main branch.

A pull request can also change the workflow file. Carefully examine all changes in `.github/workflows`.

#### Other CI systems

1. Install Node.js 22 or later, and Git.
2. Install the server. Do not use `npx` here, because a pull request could then replace the server with its own code.

   ```sh
   npm install --global access-review-mcp@0.1.3
   ```

3. Make sure that the CI system gets the full Git history, not only the last commit.
4. Run this command in your Salesforce project:

   ```sh
   access-review-mcp --report --base origin/main --head HEAD --fail-on no-go
   ```

The command writes the report to the standard output.

| Exit code | Meaning |
| --- | --- |
| 0 | The command wrote the report. |
| 1 | The review failed. There is no report. |
| 2 | The command wrote the report. The verdict is equal to the `--fail-on` value, or worse. |

If you do not set `--fail-on`, the verdict has no effect on the exit code. To see all options, use `--help`.

## Verdict

| Verdict | Condition |
| --- | --- |
| no-go | There is at least one critical finding. |
| go with fixes | There is at least one high or medium finding, and no critical finding. |
| go | There are only low or info findings, or no findings. |

The verdict is advice. A person must make the decision.

## Rules

| Rule | Severity | Finds |
| --- | --- | --- |
| SYS-01 | critical | A system permission that gives control over all data, users, code or permissions |
| SYS-02 | high | Another strong system permission, such as Customize Application or Weekly Data Export |
| SYS-03 | low | Any other new system permission |
| OBJ-01 | high | View All, Modify All or View All Fields on an object |
| OBJ-02 | medium | Delete access on an object |
| OBJ-03 | info | Read, create or edit access on an object |
| FLD-01 | high | Read or edit access to a sensitive field |
| FLD-02 | low | Read or edit access to other fields |
| ACC-01 | low | Access to an Apex class, page, flow, custom permission, credential, agent or similar |
| GST-01 | critical | A guest user (no login) can create, change or delete records, or see all records. Also: a guest user with access to a sensitive field or with a strong system permission |
| GST-02 | high | A guest user can read an object, run code, or has another system permission |
| GST-03 | medium | A guest user can read or edit other fields |
| MUT-01 | info | New access that all permission set groups with this set mute |
| SES-01 | medium | A permission set or group that is now active without activation in the session |
| OWD-01 | critical | Wider default access for external users |
| OWD-02 | high | Wider default access for internal users |
| OWD-03 | medium | Default access that is new and public, or that the server cannot compare |
| SHR-01 | critical | A guest sharing rule that is new, wider, or has a different filter |
| SHR-02 | high | A new or wider sharing rule for all internal, partner or customer portal users |
| SHR-03 | medium | Another sharing rule that is new, wider, or has a different filter |
| APX-01 | high | An Apex class that is now `without sharing` |
| APX-02 | medium | An Apex class without a sharing declaration, in API version 66.0 or earlier |
| APX-03 | low | An Apex class without a sharing declaration, in API version 67.0 or later |
| CHK-01 | high | A file that the server cannot check: broken, too large, with XML that is not permitted, or a symbolic link |
| CHK-02 | medium | A group that now includes a permission set that is not in the project |

The review shows new access one time, at the location that gives it. If a permission set gets new access, the finding also
shows the groups that now give this access. The review counts the access that users lose, but this is not a finding.

The system permissions `ViewAllData`, `ModifyAllData` and `ViewAllFieldsGlobal` include rights on objects. For
`ViewAllData`, Salesforce even requires rights on every object in the same permission set. If a change adds such a
permission together with rights that it includes, the review makes one finding for the permission. The finding shows the
number of objects. If a group mutes the permission but not the right on the object, the right has its own finding.

If your org has a namespace, a permission set group contains names such as `Acme__Sales`, but the file has the name
`Sales`. The server reads the `namespace` in `sfdx-project.json` and treats both names as the same permission set. This is
also true for the names of groups and muting permission sets. A review uses the namespace from before the change.

If a muting permission set is in two files, the org uses the file that you deploy last. The review does not know the
order. Thus, it counts only the rights that both files mute.

A group can contain a permission set that is not in the project. If the permission set is new in the group, the review
makes the finding CHK-02. If it was in the group before, the report shows it in a note. There is one note for all
groups.

### Sensitive fields

A field is sensitive if one of these conditions is true:

1. Your settings include the field.
2. The field has a compliance group, for example GDPR. A field with the sensitivity level Confidential, Restricted or
   Mission Critical is also sensitive.
3. The field name contains a word such as `birthdate`, `passport`, `salary`, `iban` or `medical`. For the full list, refer
   to [fields.ts](src/settings/rules/fields.ts).

### Settings

You can add the file `.access-review.json` to the folder that the server examines:

```json
{
  "sensitiveFields": ["Contact.Family_Notes__c", "*.Bank_*"],
  "notSensitiveFields": ["Account.Health_Score__c"],
  "maxFileSizeMb": 10
}
```

| Setting | Function |
| --- | --- |
| `sensitiveFields` | These fields are always sensitive. |
| `notSensitiveFields` | These fields are not sensitive, even if their data classification or their name says so. If a field is in both lists, it is sensitive. |
| `maxFileSizeMb` | The server does not read a larger file, and reports it as a finding. You can use a value from 1 to 50. The default is 10. |

All settings are optional. Write each field as `Object.Field`. A `*` replaces any characters.

The review uses the settings from **before** the change. Thus, a change cannot make its own review less strict. If this
file is not valid, the review uses the default settings and reports the file as a finding.

## Limits

Each result contains these limits:

- This review sees only the files in the project. It does not see who has a permission set, group or profile.
- It does not see changes that somebody made directly in the org.
- Retrieved profiles can be incomplete: they contain only entries for the components that were retrieved with them.
- It checks access only. It does not check the quality of Apex, LWC or Flow.
- The verdict is advice. A person must make the decision.

More details about the limits:

- Some other files also control access, but the server does not read them. If they change, the server lists them in the
  section "Not checked". These files are:
  - restriction rules, sharing sets and user access policies
  - sites, public groups, roles, queues and connected apps
  - sharing settings and security settings
  - deletion manifests (`destructiveChanges.xml`)
  - a few similar types.
- The server does not examine login hours, IP ranges, record types, tabs, page layouts, or the mode in which a flow
  runs.
- If an entry is no longer in a profile file, the org can still have the access. The report tells you this in a note.
- For Apex, the server reads only the declaration and the API version of a class. It does not read the queries, and it
  ignores test classes. It reports an inner class only if the class is `without sharing`.
- A muting permission set removes only the rights in its list. Salesforce can remove more rights as a result. For example,
  if a set mutes read access, users also lose edit access. The server still counts these rights as access.
- The server reads permission sets and sharing rules that are in one file or in many files (decomposed). It reads the
  source format and the metadata format.

## Development

```sh
git clone https://github.com/harrach/access-review-mcp.git
cd access-review-mcp
npm ci
npm run check    # type check, lint, build and tests
npm run example  # report of the sample project
```

`npm run check` also builds the files for npm. Run it before each release.

Each rule has at least two tests. In one test, the rule must find a change. In the other test, the rule must ignore an
almost equal change.

### Change a rule or a text

The folder [src/settings](src/settings) contains the rules and all texts of the results. The rules are in `rules`, with
one file for each section:

| File | Rules | Other content |
| --- | --- | --- |
| [system-permissions.ts](src/settings/rules/system-permissions.ts) | `SYS` | The lists of critical and strong permissions |
| [objects.ts](src/settings/rules/objects.ts) | `OBJ` | |
| [fields.ts](src/settings/rules/fields.ts) | `FLD` | The words that make a field name sensitive |
| [other-access.ts](src/settings/rules/other-access.ts) | `ACC` | |
| [guest-users.ts](src/settings/rules/guest-users.ts) | `GST` | |
| [groups.ts](src/settings/rules/groups.ts) | `MUT` | |
| [session.ts](src/settings/rules/session.ts) | `SES` | |
| [owd.ts](src/settings/rules/owd.ts) | `OWD` | |
| [sharing.ts](src/settings/rules/sharing.ts) | `SHR` | The audiences that contain all users of a type |
| [apex.ts](src/settings/rules/apex.ts) | `APX` | The API version that makes `with sharing` the default |
| [checks.ts](src/settings/rules/checks.ts) | `CHK` | Notes about the review |

Each rule has a severity, the text for the rule list (`finds`), and a fix. If the explanation is always the same, the
rule also has a `reason`. The other texts are in `messages`.

The texts that do not belong to a rule are in `texts`:

| File | Content |
| --- | --- |
| [report.ts](src/settings/texts/report.ts) | The headings and sentences of the Markdown report |
| [limits.ts](src/settings/texts/limits.ts) | The limits, and the notice for the AI |
| [names.ts](src/settings/texts/names.ts) | The names of types and rights, for example "Permission set" and "view all" |
| [file-problems.ts](src/settings/texts/file-problems.ts) | The reasons why the server cannot check a file |
| [explanation.ts](src/settings/texts/explanation.ts) | The notes in the answer of `explain_access` |

A name in braces is a placeholder, for example `{from}`. The code puts a value there. You can move or remove a
placeholder, but you cannot use a new name without a change in the code.

1. Change the text, the severity or the list in its file.
2. If you change `severity` or `finds`, make the same change in the table in [Rules](#rules).
3. If you change a limit, make the same change in [Limits](#limits).
4. Run `npm run check`. It finds an incorrect severity, and a difference between the settings and this README.
5. If a test fails because it contains the old text, change the text in the test.

To translate the results, translate the texts in these two folders. Do not translate the placeholders, the names on the
left side, or the lists of permissions, audiences and words. Keep each number after a colon, because many languages have
more than two plural forms. These texts are not in the settings and stay in English:

- The verdicts and severities in the JSON output and in `--fail-on`. Scripts can depend on them.
- The component types, such as `PermissionSet`, in the JSON output.
- The values of `rights` and `right` in the answer of `explain_access`.
- The errors, the help of the command line, and the descriptions of the tools.

The server has no setting to select a language. The test `translation.test.ts` reviews a small project that uses every
rule and every message in `settings/rules`. It fails if the result contains a text that is not in `src/settings`. If you
add a rule or a message, also add a case to this small project.

The files in `src/settings` are part of the server. A project that the server examines cannot change them. The project can
only have its own [settings](#settings) in `.access-review.json`.

### Code structure

The code in `src` has one folder for each task. The review goes through the folders in this order:

| Folder | Task |
| --- | --- |
| `source` | Reads files from Git and from disk. It does not read files that are not in the project folder. It does not know the types of Salesforce metadata. |
| `metadata` | Knows the Salesforce files. It finds the type of a file from its path, and reads the content. |
| `load` | Reads all files of one type and puts each component together. It keeps a list of the files that it cannot read. |
| `access` | Calculates access: which right includes another right, and what a group gives after muting. |
| `rules` | Compares two states and makes the findings. The severity and the text of each rule are in `settings/rules`. |
| `review`, `explain` | Do the work of the tools with the folders above. |
| `report` | Writes the Markdown report. |
| `tools` | Defines the MCP tools: name, input and output. |

Two folders are not in the table, because all other folders can use them:

- `settings` contains the rules and the texts as plain data. It uses no other folder.
- `text` contains the functions that clean, fill and sort text.

A folder in the table uses only these two folders and the folders that are above it. Some folders also use the files
`config.ts` and `project.ts`.

The most important files directly in `src` are:

- `index.ts` starts the server or writes the report. `command-line.ts` reads the options of the command.
- `server.ts` creates the MCP server with its tools.
- `project.ts` opens the project folder and its Git states.
- `config.ts` reads the file `.access-review.json` of a project.

To extend the code, start at these locations:

- **A rule:** add it to its file in `settings/rules` and to the table in [Rules](#rules). Then make the finding in the
  file in `rules` that compares this type of access. For a new file in `settings/rules`, also add its rules to
  `rules/catalog.ts`.
- **A type of file:** add it to `metadata/classify.ts`. Then add a reader in `metadata`, a loader in `load` and a
  comparison in `rules`. Connect them in `review/component-steps.ts`.
- **A type of entry in a permission set or profile:** add it to `metadata/access-entries.ts`. If it is a new kind
  of right, also add the kind to `metadata/grant.ts` and its name to `settings/texts/names.ts`.
- **A tool:** add a file to `tools` and register the tool in `server.ts`.

## Security

Report security problems by email. Do not use a public issue. Refer to [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Copyright AFDAL, [afdal.ba](https://afdal.ba).

Salesforce is a trademark of Salesforce, Inc. This project is not affiliated with, sponsored by or endorsed by
Salesforce, Inc.
