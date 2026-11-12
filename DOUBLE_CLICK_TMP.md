# The current implementaion WIP

- config-provider and setting-provider added configcat.settings.click
- configcat.settings.click uses the double-click checker to detect DBC

## UPDATE 1:
- setting-provider test how the workbench.list.openMode should work....

### SOME INFO

Current implementation
It assigns the intermediary command configcat.settings.click:

Mouse interaction
    ↓
VS Code decides whether to activate the item using workbench.list.openMode
    ↓
configcat.settings.click
    ↓
Our DoubleClickDetector requires two activations within 500 ms
    ↓
openSettingPanelCommand

So there are two layers deciding whether to run the action.

With workbench.list.openMode: "doubleClick", VS Code already waits for a double-click. It then invokes our intermediary command once, which the detector ignores because it expects two invocations.

First approach: let VS Code handle activation
Instead, assign the existing action command directly in the setting Resource constructor:

this.command = {
  command: "configcat.settings.values",
  title: "View or Update Feature Flag values",
  arguments: [this],
};

That command is already registered to call openSettingPanelCommand.

Likewise, for config leaves in the config Resource constructor:

this.command = {
  command: "configcat.configs.connect",
  title: "Connect Config to Workspace",
  arguments: [this],
};

The intermediary click commands and detector would no longer be needed.

How workbench.list.openMode applies
The user can choose this in VS Code Settings—search for Workbench › List: Open Mode—or set:

"workbench.list.openMode": "doubleClick"

VS Code reads this setting automatically. Our providers do not need to read it or implement click detection.

With direct command assignment:

Interaction	singleClick setting	doubleClick setting
Single mouse click	Runs the action	Only selects
Mouse double-click	Can run the action twice¹	Runs the action once
Enter on the item	Runs the action	Runs the action
¹ Single-click activation followed by double-click activation. Custom commands do not automatically get editor-style preview/pinning behaviour.

Important limitation
This is a shared VS Code setting, not a setting we can apply only to these two trees. It affects other participating trees and lists too.

Therefore, the first approach means “follow the user’s preferred activation behaviour,” not “always require double-click in ConfigCat.” If the latter is mandatory, direct command assignment alone does not satisfy it.

