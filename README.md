# access-review-mcp

An MCP server that reviews access changes in Salesforce projects before release.

It compares two Git states of your project and answers three questions:

- **Who gains access to what?**
- **How risky is it?**
- **Is it ready to release?**

This is useful when many people, or AI tools, change permission sets and profiles. A small change in one XML file can
open all records to all users, and it is easy to miss in a normal code review.

- **Same input, same result.** Fixed rules decide. The server does not call an AI model.
- **Local and read-only.** No login to an org, no network calls, no telemetry. It never changes your files.
- **It knows groups and muting.** It compares the access that users really get, not only the lines in a file.

## Tools

| Tool | What it does |
| --- | --- |
| `review_access_changes` | Lists every access change with severity, file, line, reason and fix. |
| `explain_access` | Says what one permission set, group or profile gives, from the files. |
| `release_report` | Writes a short report with a verdict: go, go with fixes, or no-go. |

`review_access_changes` and `release_report` compare your files on disk with `HEAD`, or any two branches, tags or commits.
By default, the review starts at the commit where your branch started, so newer work on the other branch is not mixed in.

## Sample report

The [sample project](examples/nonprofit) belongs to Tall Pines Community Kitchen, a nonprofit that does not exist.
Its change is called "Give the kitchen team what it needs". This is the complete report:

> # Access review: no-go
>
> At least one finding is critical. Do not release this change before it is fixed. Some changed files were not checked. Review them by hand.
>
> Compared `feature/kitchen-team` (3cd86a5) with `main` (602c53e). 6 access files changed.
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
> 1 low and 0 info findings are not listed here. Use `review_access_changes` to see all of them.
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

The change also adds a permission set with View All to the group. The report does not show it, because the group mutes it.

To make this report yourself, run `npm run example`.

## Setup

You need [Node.js](https://nodejs.org) 22 or later and Git.

```sh
git clone https://github.com/harrach/mcp-salesforce-officer.git
cd mcp-salesforce-officer
npm ci
npm run build
```

In the examples below, replace `/path/to` with your own folders. On Windows, use `/` in the paths too.

### Claude Code

Run this once. It adds the server for all your projects:

```sh
claude mcp add --scope user access-review node /path/to/mcp-salesforce-officer/dist/index.js
```

Then open Claude Code in your Salesforce project. The server reviews the folder where you open it. Ask, for example:
_"Use access-review to write a release report for this branch against origin/main."_

### Other MCP clients

Most clients, for example Claude Desktop and Cursor, use this form:

```json
{
  "mcpServers": {
    "access-review": {
      "command": "node",
      "args": ["/path/to/mcp-salesforce-officer/dist/index.js", "--project", "/path/to/salesforce-project"]
    }
  }
}
```

VS Code uses `.vscode/mcp.json`, with `"servers"` instead of `"mcpServers"` and one more line: `"type": "stdio"`.

`--project` is the Salesforce project to review. It must be in a Git repository. Without it, the server uses the current
folder. The tools cannot change the project.

## Verdict

| Verdict | When |
| --- | --- |
| no-go | At least one critical finding |
| go with fixes | At least one high or medium finding |
| go | Only low or info findings, or none |

The verdict is advice. A person makes the decision.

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
| GST-01 | critical | A guest user (no login) can create, change or delete records, see all records, use a sensitive field, or has a strong system permission |
| GST-02 | high | A guest user can read an object, run code, or has another system permission |
| GST-03 | medium | A guest user can read or edit other fields |
| MUT-01 | info | New access that every permission set group with this set mutes |
| SES-01 | medium | A permission set or group that no longer needs activation in the session |
| OWD-01 | critical | Wider default access for external users |
| OWD-02 | high | Wider default access for internal users |
| OWD-03 | medium | Default access that is new and public, or that cannot be compared |
| SHR-01 | critical | A guest sharing rule that is new, wider, or has a different filter |
| SHR-02 | high | A new or wider sharing rule for all internal, partner or customer portal users |
| SHR-03 | medium | Another sharing rule that is new, wider, or has a different filter |
| APX-01 | high | An Apex class that is now `without sharing` |
| APX-02 | medium | An Apex class without a sharing declaration, in API version 66.0 or earlier |
| APX-03 | low | An Apex class without a sharing declaration, in API version 67.0 or later |
| CHK-01 | high | A file that could not be checked: broken, too large, not normal XML, or a symbolic link |
| CHK-02 | medium | A group that now includes a permission set that is not in the project |

New access is reported once, at the place where it is given. When a permission set gets new access, the finding also
names the groups that now give it. Access that somebody loses is counted, but it is not a finding.

### Sensitive fields

A field is sensitive when one of these is true:

1. Your settings list it.
2. The field has a data classification: a compliance group (for example GDPR), or the sensitivity level Confidential,
   Restricted or Mission Critical.
3. Its name contains a word such as `birthdate`, `passport`, `salary`, `iban` or `medical`. The full list is in
   [sensitive.ts](src/rules/sensitive.ts).

### Settings

You can add a file `.access-review.json` to your Salesforce project. All settings are optional:

```json
{
  "sensitiveFields": ["Contact.Family_Notes__c", "*.Bank_*"],
  "notSensitiveFields": ["Account.Health_Score__c"],
  "maxFileSizeMb": 10
}
```

The review uses the settings from **before** the change, so that a change cannot loosen its own review.

## Limits

Every result contains these limits:

- This review sees only the files in the project. It does not see who has a permission set, group or profile.
- It does not see changes that somebody made directly in the org.
- Retrieved profiles can be incomplete: they contain only entries for the components that were retrieved with them.
- It checks access only. It does not check the quality of Apex, LWC or Flow.

More details:

- These files also decide access, but the server does not read them. It lists them under "Not checked" when they change:
  restriction rules, sharing sets, user access policies, sites, public groups, roles, queues, connected apps, sharing and
  security settings, deletion manifests (`destructiveChanges.xml`) and a few similar types.
- It does not look at login hours, IP ranges, record types, tabs, page layouts, or the mode that a flow runs in.
- When an entry disappears from a profile file, the org can still have the access. The report says so in a note.
- For Apex, it reads how a class is declared. It does not read the queries, and it skips test classes. It reports a class
  inside another class only when it is `without sharing`.
- A muting permission set takes away exactly the rights that it lists. Rights that Salesforce takes away as a result, for
  example edit access when read access is muted, still count as access.
- It reads normal and split (decomposed) permission sets and sharing rules, in source format and metadata format.

## Development

```sh
npm run check    # type check, lint, build and tests
npm run example  # report of the sample project
```

`npm run check` also builds the files for npm, so run it before every release.

Every rule has at least one test with a change that it must find, and one with a similar change that it must not find.

## Security

Please report security problems by email, not in a public issue. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Copyright AFDAL, [afdal.ba](https://afdal.ba).

Salesforce is a trademark of Salesforce, Inc. This project is not connected with Salesforce.
