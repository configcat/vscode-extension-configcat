import { ConfigModel, EnvironmentModel, EvaluationVersion, ProductModel, SettingModel } from "configcat-publicapi-node-client";
import * as vscode from "vscode";
import { AuthenticationProvider } from "../authentication/authentication-provider";
import { ConfigCatWorkspaceConfiguration } from "../configuration/workspace-configuration";
import { WorkspaceConfigurationProvider } from "../configuration/workspace-configuration-provider";
import { DoubleClickDetector } from "../double-click-detector";
import { handleError } from "../error-handler";
import { EnvironmentInput } from "../inputs/environment-input";
import { SettingSearchInput } from "../inputs/setting-search-input";
import { PublicApiService } from "../public-api/public-api.service";
import { CreateSettingWebPanel } from "../webpanel/create-setting-webpanel";
import { SettingWebPanel } from "../webpanel/setting-webpanel";

export class SettingProvider implements vscode.TreeDataProvider<Resource> {

  treeView: vscode.TreeView<Resource | undefined> | null = null;
  selectedSetting: string | null = null;
  private readonly doubleClickDetector = new DoubleClickDetector();

  constructor(private readonly context: vscode.ExtensionContext,
    private readonly authenticationProvider: AuthenticationProvider,
    private readonly publicApiService: PublicApiService,
    private readonly workspaceConfigurationProvider: WorkspaceConfigurationProvider) {
  }
  private readonly _onDidChangeTreeData: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData: vscode.Event<void> = this._onDidChangeTreeData.event;

  setSelectedSetting(settingId: string): void {
    this.selectedSetting = settingId;
  }

  selectSettingInTreeView(resource?: Resource): void {
    if (resource?.resourceId) {
      this.setSelectedSetting(resource.resourceId);
    }
    if (!this.treeView) {
      return;
    }
    this.treeView?.reveal(resource, { select: true, focus: true, expand: false });
  }

  async refreshCommand(resource?: Resource): Promise<void> {
    if (resource?.resourceId) {
      this.selectSettingInTreeView(resource);
    }
    await this.refresh();
  }

  async refresh(): Promise<void> {
    this._onDidChangeTreeData.fire();
    await this.refreshHeader();
  }

  async refreshHeader(): Promise<void> {
    try {
      const publicApiConfiguration = await this.authenticationProvider.getAuthenticationConfiguration();
      const workspaceConfiguration = await this.workspaceConfigurationProvider.getWorkspaceConfiguration();
      if (!publicApiConfiguration || !workspaceConfiguration?.publicApiBaseUrl || !workspaceConfiguration.configId) {
        this.setDescription("");
        return;
      }
      const configsService = this.publicApiService.createConfigsService(publicApiConfiguration, workspaceConfiguration.publicApiBaseUrl);
      const config = await configsService.getConfig(workspaceConfiguration.configId);
      this.setDescription(config.data.name || "");
    } catch (error: unknown) {
      void handleError("Could not load Settings.", error as Error, this.authenticationProvider);
      console.log(error);
      this.setDescription("");
    }
  }

  getTreeItem(element: Resource): vscode.TreeItem {
    return element;
  }

  // we have to implement a dummy getParent to user treeView.reval
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  getParent(_element?: Resource): vscode.ProviderResult<Resource> {
    // eslint-disable-next-line no-undefined
    return undefined;
  }

  getChildren(element?: Resource): Thenable<Resource[]> {
    if (element) {
      this.selectedSetting = null;
      return Promise.resolve([]);
    }

    return Promise.all([
      this.authenticationProvider.getAuthenticationConfiguration(),
      this.workspaceConfigurationProvider.getWorkspaceConfiguration(),
    ]).then(
      values => {
        this.setMessage("");
        const statusBar = vscode.window.createStatusBarItem();
        statusBar.text = "ConfigCat - Loading Settings...";
        statusBar.show();

        const publicApiConfiguration = values[0];
        const workspaceConfiguration = values[1];
        if (!publicApiConfiguration || !workspaceConfiguration?.publicApiBaseUrl || !workspaceConfiguration.configId) {
          statusBar.hide();
          this.selectedSetting = null;
          return [];
        }

        const settingsService = this.publicApiService.createSettingsService(publicApiConfiguration, workspaceConfiguration.publicApiBaseUrl);
        return settingsService.getSettings(workspaceConfiguration.configId).then(settings => {
          const items = settings.data.map((s) => this.createResourceFromSetting(s));
          statusBar.hide();
          if (this.selectedSetting) {
            const selectedResource = items.find(resource => resource?.resourceId === this.selectedSetting);
            if (selectedResource) {
              this.treeView?.reveal(selectedResource, { select: true, focus: true, expand: false });
            }
            this.selectedSetting = null;
          }
          return items;
        }, (error: unknown) => {
          void handleError("Could not load Settings.", error as Error, this.authenticationProvider);
          statusBar.hide();
          this.setMessage("Could not load Settings.");
          this.selectedSetting = null;
          return [];
        });
      },
      () => {
        this.selectedSetting = null;
        return [];
      });
  }

  private createResourceFromSetting(setting: SettingModel): Resource {
    return new Resource(String(setting.settingId), setting.name ?? "",
      setting.key ?? "", setting.hint ?? "",
      vscode.TreeItemCollapsibleState.None);
  }

  async openInDashboardCommand(resource: Resource) {
    this.selectSettingInTreeView(resource);
    let workspaceConfiguration: ConfigCatWorkspaceConfiguration | null;
    try {
      workspaceConfiguration = await this.workspaceConfigurationProvider.getWorkspaceConfiguration();
    } catch (error: unknown) {
      console.log(error);
      return;
    }

    if (!workspaceConfiguration?.dashboardBaseUrl || !workspaceConfiguration.configId || !workspaceConfiguration.productId) {
      return;
    }

    return await vscode.commands.executeCommand("vscode.open", vscode.Uri.parse(workspaceConfiguration.dashboardBaseUrl + "/"
            + workspaceConfiguration.productId + "/" + workspaceConfiguration.configId));
  }

  async openCreatePanelCommand() {
    let authenticationConfiguration = null;
    let workspaceConfiguration = null;
    try {
      authenticationConfiguration = await this.authenticationProvider.getAuthenticationConfiguration();
      workspaceConfiguration = await this.workspaceConfigurationProvider.getWorkspaceConfiguration();
    } catch (error: unknown) {
      console.log(error);
      return;
    }
    if (!authenticationConfiguration
            || !workspaceConfiguration?.publicApiBaseUrl
            || !workspaceConfiguration.configId
            || !workspaceConfiguration.productId) {
      return;
    }

    const configsService = this.publicApiService.createConfigsService(authenticationConfiguration, workspaceConfiguration.publicApiBaseUrl);
    let configModel: ConfigModel | undefined;
    try {
      configModel = (await configsService.getConfig(workspaceConfiguration.configId)).data;
    } catch (error: unknown) {
      void handleError("Could not open Create Setting.", error as Error, this.authenticationProvider);
      console.log(error);
      return;
    }

    const productService = this.publicApiService.createProductsService(authenticationConfiguration, workspaceConfiguration.publicApiBaseUrl);
    let productModel: ProductModel | undefined;
    try {
      productModel = (await productService.getProduct(workspaceConfiguration.productId)).data;
    } catch (error: unknown) {
      void handleError("Could not open Create Setting.", error as Error, this.authenticationProvider);
      console.log(error);
      return;
    }
    return new CreateSettingWebPanel(this.context, authenticationConfiguration, workspaceConfiguration,
      productModel.name, configModel.name, this, this.authenticationProvider);
  }

  async searchSettingsCommand() {
    let authenticationConfiguration = null;
    let workspaceConfiguration = null;
    try {
      authenticationConfiguration = await this.authenticationProvider.getAuthenticationConfiguration();
      workspaceConfiguration = await this.workspaceConfigurationProvider.getWorkspaceConfiguration();
    } catch (error: unknown) {
      console.log(error);
      return;
    }
    if (!authenticationConfiguration
            || !workspaceConfiguration?.publicApiBaseUrl
            || !workspaceConfiguration.configId
            || !workspaceConfiguration.productId) {
      return;
    }

    const settingsService = this.publicApiService.createSettingsService(authenticationConfiguration, workspaceConfiguration.publicApiBaseUrl);
    let settings: SettingModel[];
    await settingsService.getSettings(workspaceConfiguration.configId)
      .then(settings => settings.data)
      .catch((error: unknown) => {
        void handleError("Could not load Settings.", error as Error, this.authenticationProvider);
        console.log(error);
        return;
      });

    let setting: SettingModel;
    try {
      setting = await SettingSearchInput.searchSettings(settings!);
    } catch (error: unknown) {
      void handleError("Could not search Settings.", error as Error, this.authenticationProvider);
      console.log(error);
      return;
    }

    if (!setting) {
      return;
    }

    this.selectSettingInTreeView(this.createResourceFromSetting(setting));
    if (workspaceConfiguration.openAutomaticallySearchedFeatureFlag) {
      await this.openSettingPanel(setting.settingId);
    }

  }

  copyToClipboardCommand(resource: Resource) {
    if (!resource) {
      return;
    }
    this.selectSettingInTreeView(resource);
    vscode.env.clipboard.writeText(resource.name);
  }

  findUsageCommand(resource: Resource) {
    if (!resource) {
      return;
    }
    this.selectSettingInTreeView(resource);
    vscode.commands.executeCommand("search.action.openNewEditor", { query: resource.label });
  }

  async openSettingPanelCommand(resource: Resource) {
    if (!resource) {
      return;
    }
    this.selectSettingInTreeView(resource);
    await this.openSettingPanel(+resource.resourceId);
  }

  async openSettingPanel(settingId: number) {

    let authenticationConfiguration = null;
    let workspaceConfiguration = null;
    try {
      authenticationConfiguration = await this.authenticationProvider.getAuthenticationConfiguration();
      workspaceConfiguration = await this.workspaceConfigurationProvider.getWorkspaceConfiguration();
    } catch (error: unknown) {
      console.log(error);
      return;
    }
    if (!authenticationConfiguration
            || !workspaceConfiguration?.publicApiBaseUrl
            || !workspaceConfiguration.configId
            || !workspaceConfiguration.productId) {
      return;
    }

    const environmentsService = this.publicApiService.createEnvironmentsService(authenticationConfiguration, workspaceConfiguration.publicApiBaseUrl);

    let environmentId: string;
    let environments: EnvironmentModel[];
    try {
      environments = (await environmentsService.getEnvironments(workspaceConfiguration.productId)).data;
      environmentId = await EnvironmentInput.pickEnvironment(environments);
    } catch (error: unknown) {
      void handleError("Could not open Setting Panel.", error as Error, this.authenticationProvider);
      console.log(error);
      return;
    }

    if (!environmentId) {
      return;
    }

    const environmentName = environments.find(e => e.environmentId === environmentId)?.name;

    const configsService = this.publicApiService.createConfigsService(authenticationConfiguration, workspaceConfiguration.publicApiBaseUrl);
    let configModel: ConfigModel | undefined;
    try {
      configModel = (await configsService.getConfig(workspaceConfiguration.configId)).data;
    } catch (error: unknown) {
      void handleError("Could not open Setting Panel.", error as Error, this.authenticationProvider);
      console.log(error);
      return;
    }
    const evaluationVersion = configModel?.evaluationVersion ? configModel?.evaluationVersion : EvaluationVersion.V1;

    const settingsService = this.publicApiService.createSettingsService(authenticationConfiguration, workspaceConfiguration.publicApiBaseUrl);
    let settingModel: SettingModel | undefined;
    try {
      settingModel = (await settingsService.getSetting(settingId)).data;
    } catch (error: unknown) {
      void handleError("Could not open Setting Panel.", error as Error, this.authenticationProvider);
      console.log(error);
      return;
    }

    return new SettingWebPanel(this.context, authenticationConfiguration, workspaceConfiguration, environmentId, environmentName || "", settingModel.settingId, settingModel.name, evaluationVersion, this, this.authenticationProvider);
  }

  setMessage(message: string) {
    if (!this.treeView) {
      return;
    }
    this.treeView.message = message;
  }

  setDescription(description: string) {
    if (!this.treeView) {
      return;
    }
    if (description) {
      this.treeView.title = description;
      this.treeView.description = "FEATURE FLAGS & SETTINGS";
    } else {
      this.treeView.title = "FEATURE FLAGS & SETTINGS";
      this.treeView.description = "";
    }
  }

  async registerProviders(): Promise<void> {
    const newTreeView = vscode.window.createTreeView("configcat.settings", {
      treeDataProvider: this,
      showCollapseAll: true,
    });
    this.context.subscriptions.push(newTreeView);
    this.treeView = newTreeView;
    this.context.subscriptions.push(vscode.commands.registerCommand("configcat.settings.refresh",
      async (resource: Resource) => {
        await this.refreshCommand(resource);
      }));
    this.context.subscriptions.push(vscode.commands.registerCommand("configcat.settings.openInDashboard",
      (resource: Resource) => this.openInDashboardCommand(resource)));
    this.context.subscriptions.push(vscode.commands.registerCommand("configcat.settings.copyToClipboard",
      (resource: Resource) => this.copyToClipboardCommand(resource)));
    this.context.subscriptions.push(vscode.commands.registerCommand("configcat.settings.findUsages",
      (resource: Resource) => this.findUsageCommand(resource)));
    this.context.subscriptions.push(vscode.commands.registerCommand("configcat.settings.values",
      (resource: Resource) => this.openSettingPanelCommand(resource)));
    // this.context.subscriptions.push(vscode.commands.registerCommand(Resource.settingClickCommand,
    //   async (resource: Resource) => {
    //     if (this.doubleClickDetector.isDoubleClick(resource.resourceId)) {
    //       await this.openSettingPanelCommand(resource);
    //     }
    //   }));
    //Test the single click behavior for opening the setting panel and the workbench.list.openMode setting
    this.context.subscriptions.push(vscode.commands.registerCommand(Resource.settingClickCommand,
      (resource: Resource) => this.openSettingPanelCommand(resource)));
    this.context.subscriptions.push(vscode.commands.registerCommand("configcat.settings.add",
      async () => this.openCreatePanelCommand()));
    this.context.subscriptions.push(vscode.commands.registerCommand("configcat.settings.search",
      async () => this.searchSettingsCommand()));
    this.context.subscriptions.push(
      vscode.workspace.onDidChangeConfiguration(async e => {
        if (e.affectsConfiguration(WorkspaceConfigurationProvider.configurationKey)) {
          await this.refresh();
        }
      })
    );

    this.context.subscriptions.push(
      this.context.secrets.onDidChange(async e => {
        if (e.key === AuthenticationProvider.secretKey) {
          await this.refresh();
        }
      })
    );

    await this.refreshHeader();
  }
}

class Resource extends vscode.TreeItem {
  static readonly settingClickCommand = "configcat.settings.click";

  constructor(
    public resourceId: string,
    public readonly key: string,
    public readonly name: string,
    public readonly hint: string,
    public override readonly collapsibleState: vscode.TreeItemCollapsibleState
  ) {
    super(key, collapsibleState);
    this.description = name;
    this.tooltip = hint;
    this.contextValue = "Setting";
    this.command = { command: Resource.settingClickCommand, title: "", arguments: [this] };
  }
}
