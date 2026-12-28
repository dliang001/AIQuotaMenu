// Native accessory, not a normal window. Dense system typography, one column,
// teal remaining-capacity bars, gold only for warnings. Light/dark follow macOS.
import AppKit
import SwiftUI
import ServiceManagement
import UserNotifications

private enum Scope: String, CaseIterable, Identifiable {
    case all = "总览", agent = "Agent", web = "网页", api = "API", rewards = "领取", sources = "来源"
    var id: String { rawValue }
}
private struct Source: Identifiable {
    let id: String, name: String, scope: Scope, origin: String
    var url: String? = nil
    var command: String? = nil
    var grant:Bool { id=="geminiAPI" || id=="openaiAPI" }
    var browser:Bool { scope == .web || grant || id=="googleBenefits" }
    static let sharedOnly:Set<String>=["claudeWeb","kimiWeb","workbuddy","grokWeb","minimax"]
    var interval:TimeInterval { browser ? 900 : 300 }
    static let list = [
        Source(id:"googleBenefits",name:"Google 权益",scope:.rewards,origin:"Google One 与开发者权益 · 只读检查"),
        Source(id:"codex",name:"Codex",scope:.agent,origin:"Codex CLI · 仅与同一账号的 ChatGPT 共用方案额度",url:"https://chatgpt.com/codex/settings/usage"),
        Source(id:"grokWeb",name:"Grok",scope:.web,origin:"Chrome 9222 · Grok 账单页 · 明细是已用占比，不是剩余次数",url:"https://grok.com/dashboard/billing"),
        Source(id:"grok",name:"Grok CLI",scope:.agent,origin:"Grok 官方计费 · 统一计费时与同账号网页共享周额度",command:"grok login --oauth"),
        Source(id:"geminiAPI",name:"Gemini",scope:.api,origin:"Google Cloud · 开发者月赠金，可用于符合条件的 Gemini API 及其他云服务。不是 Google One 点数。",url:"https://console.cloud.google.com/billing"),
        Source(id:"openaiAPI",name:"OpenAI",scope:.api,origin:"OpenAI Platform → Credit Grants · 账单原始状态；Inactive 不计入可用余额，与 ChatGPT 周额度分开",url:"https://platform.openai.com/settings/organization/billing/credit-grants"),
        Source(id:"agy",name:"Antigravity",scope:.agent,origin:"Google · agy usage · 各模型组单独计量，不等同于 Claude 或 OpenAI 订阅",command:"agy login"),
        Source(id:"gemini",name:"Gemini",scope:.web,origin:"Chrome · Gemini 用量页 · 仅列出明确提供的额度",url:"https://gemini.google.com/usage"),
        Source(id:"deepseek",name:"DeepSeek",scope:.api,origin:"DeepSeek 官方余额接口 · 各币种单独列出",url:"https://platform.deepseek.com/usage"),
        Source(id:"workbuddy",name:"WorkBuddy",scope:.web,origin:"Chrome 9222 · 套餐与用量 · 已安装不代表网页登录",url:"https://www.workbuddy.cn/profile/plans-usage"),
        Source(id:"kimiWeb",name:"Kimi",scope:.web,origin:"Chrome 9222 · Kimi 控制台，与 CLI 分开核对，不合计",url:"https://www.kimi.com/code/console"),
        Source(id:"minimax",name:"MiniMax",scope:.web,origin:"Chrome 9222 · 国内站 Coding Plan 用量，非设计端点数",url:"https://platform.minimax.cn/console/usage"),
        Source(id:"chatgpt",name:"ChatGPT",scope:.web,origin:"Chrome · 设置 → 用量 · 仅与同一账号的 Codex 共用",url:"https://chatgpt.com/settings/usage"),
        Source(id:"claudeWeb",name:"Claude",scope:.web,origin:"Chrome · Claude 用量页",url:"https://claude.ai/settings/usage"),
        Source(id:"claude",name:"Claude Code",scope:.agent,origin:"Claude CLI · 仅检查登录状态，订阅额度见网页用量页",command:"claude auth login"),
        Source(id:"kimi",name:"Kimi Code",scope:.agent,origin:"Kimi Code · 当前 CLI 账号的用量接口",command:"~/.kimi-code/bin/kimi login")
    ]
}
private struct Metric: Decodable {
    let label: String, percent: Double?, value: String?, negative: Bool?, reset: Double?, resetText: String?
    let resetDate:String?, resetZone:String?, estimated:Bool?, noExpiry:Bool?
    let expires: Double?, amountLeft: String?, amountTotal: String?, spent: String?, endDate: String?, startDate:String?, grantStatus:String?, unavailable:Bool?
    let target:String?, action:String?, offer:Bool?, path:String?, hasQuota:Bool?
    var display: String {
        if amountLeft != nil, let value {return value}
        guard let n = percent else { return value ?? "—" }
        return Level.percentText(n)
    }
    func expired(_ date: Date) -> Bool {
        if let endDate { return endDate < stamp(date,"yyyy-MM-dd") }
        if let resetDate {return resetDate < stamp(date,"yyyy-MM-dd",zone:resetZone)}
        return (expires ?? reset).map { $0 <= date.timeIntervalSince1970 } ?? false
    }
    func resetLabel(_ now: Date) -> String {
        if noExpiry==true {return "无到期日"}
        if let endDate {return endDate.replacingOccurrences(of:"-",with:"/")+" 到期"}
        if let expires {return stamp(Date(timeIntervalSince1970:expires),"yyyy/MM/dd HH:mm")+" 到期"}
        if let reset {
            let formatted=stamp(Date(timeIntervalSince1970:reset),"yyyy/MM/dd HH:mm")
            return formatted+(estimated==true ? " 预计重置" : " 重置")
        }
        if let resetDate {
            let date=resetDate.replacingOccurrences(of:"-",with:"/")
            return [date,resetText,resetZone,"重置"].compactMap{$0}.joined(separator:" ")
        }
        if let s=resetText,!s.isEmpty {
            if s.range(of:#"^\d\d:\d\d( UTC)?$"#,options:.regularExpression) != nil {return s+" 重置 · 日期未知"}
            return s+" 重置"
        }
        return "截止日期未提供"
    }
    // Keep the date and the time/action on whole lines in the narrow quota column.
    func compactDeadline(_ now:Date,_ language:AppLanguage)->String {
        let text=resetLabel(now)
        if language == .english,let resetDate,let resetZone,resetText==nil {
            return "Resets ("+resetZone+")\n"+resetDate.replacingOccurrences(of:"-",with:"/")
        }
        if reset != nil || expires != nil || (resetDate != nil && (resetText != nil || resetZone != nil)) {
            return text.split(separator:" ",maxSplits:1).map{language.text(String($0))}.joined(separator:"\n")
        }
        return text.components(separatedBy:" · ").map(language.text).joined(separator:"\n")
    }
}
private struct Report: Decodable {
    let id: String, checkedAt: Double, rows: [Metric]?, sub: String?, note: String?, error: String?, stale: Bool?
    var detected:String? = nil
    var parts:[Metric]? = nil
    var sessionScope:String? = nil // transient context or local random profile ID; never export browser context
    var net:String? = nil
    var allowance:String? = nil
    var linked:Bool? = nil
    var previousWindow:Bool? = nil
    var authRequired:Bool? = nil
    var profileOptions:[String]? = nil
    var slot:Int? = nil
    var accountSlots:[Int]? = nil
    var accountCount:Int? = nil
    var listed:String? = nil
    var detailsRead:Int? = nil
    var periodNote:String? = nil
    var pageZone:String? = nil
    var eligible:String? = nil
    var offer:Bool? = nil
    var absent:Bool {error=="未检测到应用或网页"}
    var date: Date { Date(timeIntervalSince1970:checkedAt) }
    var useful: Bool { error == nil && rows?.isEmpty == false }
    func old(_ now: Date, _ source: Source) -> Bool { previousWindow == true || stale == true || now.timeIntervalSince(date) > source.interval + 75 }
    static func failed(_ id: String,_ reason: String) -> Report {
        Report(id:id,checkedAt:Date().timeIntervalSince1970,rows:nil,sub:nil,note:nil,error:reason,stale:nil)
    }
}
private struct RewardItem:Decodable,Identifiable {
    var id:String,name:String,kind:String,title:String,state:String,detail:String
    var checkedAt:Double? = nil
    var claimed:Bool? = nil
    var claimable:Int? = nil
    var confirmed:Bool {state=="checked" || (state=="claimed" && claimed==true)}
    var daily:Bool {kind=="daily"}
    func current(at now:Date)->Bool {
        guard let checkedAt else{return false}
        return Calendar.autoupdatingCurrent.isDate(now,inSameDayAs:Date(timeIntervalSince1970:checkedAt))
    }
}
private struct RewardSnapshot:Decodable { let checkedAt:Double; let items:[RewardItem] }
private let rewardDefaults:[RewardItem] = [
    RewardItem(id:"workbuddyDaily",name:"WorkBuddy",kind:"daily",title:"每日积分",state:"unchecked",detail:"尚未检查"),
    RewardItem(id:"minimaxDaily",name:"MiniMax Code",kind:"daily",title:"每日签到",state:"unchecked",detail:"尚未检查"),
    RewardItem(id:"zcodeRewards",name:"ZCode",kind:"event",title:"奖励任务",state:"unchecked",detail:"尚未检查")
]
private func stamp(_ date: Date,_ format: String = "HH:mm",zone:String?=nil) -> String {
    let f=DateFormatter();f.locale=Locale(identifier:"zh_CN");f.timeZone=zone.flatMap{TimeZone(identifier:$0)} ?? .autoupdatingCurrent;f.dateFormat=format;return f.string(from:date)
}
private func verifiedAt(_ r:Report)->String {
    let f=DateFormatter();f.locale=Locale(identifier:"zh_CN")
    f.timeZone=r.pageZone.flatMap{TimeZone(identifier:$0)} ?? .autoupdatingCurrent
    f.dateFormat="HH:mm:ss O"
    return (r.error == nil && r.stale != true ? "核对于 " : "尝试于 ")+f.string(from:r.date)
}
private enum Worker {
    static let node: URL? = {
        let home=FileManager.default.homeDirectoryForCurrentUser.path
        if let bundled=Bundle.main.url(forAuxiliaryExecutable:"node") {return bundled}
        return [home+"/.hermes/node/bin/node", home+"/.local/bin/node", "/opt/homebrew/bin/node", "/usr/local/bin/node"].first { FileManager.default.isExecutableFile(atPath:$0) }.map { URL(fileURLWithPath:$0) }
    }()
    static func rewardsJob(_ args:[String]) -> Process? {
        guard let exe=node, let script=Bundle.main.url(forResource:"rewards",withExtension:"mjs") else { return nil }
        let p=Process();p.executableURL=exe;p.arguments=[script.path]+args
        p.currentDirectoryURL=FileManager.default.homeDirectoryForCurrentUser
        var env=["HOME":FileManager.default.homeDirectoryForCurrentUser.path,"PATH":"/usr/bin:/bin:/usr/sbin:/sbin","LANG":"en_US.UTF-8"]
        for k in ["USER","LOGNAME","TMPDIR","__CF_USER_TEXT_ENCODING"] { env[k]=ProcessInfo.processInfo.environment[k] }
        p.environment=env;p.standardError=FileHandle.nullDevice;p.standardInput=FileHandle.nullDevice;p.standardOutput=FileHandle.nullDevice;return p
    }
    static func job(_ ids: [String]) -> Process? {
        guard let exe=node, let script=Bundle.main.url(forResource:"quota",withExtension:"mjs") else { return nil }
        let p=Process();p.executableURL=exe;p.arguments=[script.path]+ids
        p.currentDirectoryURL=FileManager.default.homeDirectoryForCurrentUser
        var env=["HOME":FileManager.default.homeDirectoryForCurrentUser.path,"PATH":"/usr/bin:/bin:/usr/sbin:/sbin","LANG":"en_US.UTF-8"]
        for k in ["USER","LOGNAME","TMPDIR","__CF_USER_TEXT_ENCODING"] { env[k]=ProcessInfo.processInfo.environment[k] }
        p.environment=env;p.standardError=FileHandle.nullDevice;p.standardInput=FileHandle.nullDevice;p.standardOutput=FileHandle.nullDevice;return p
    }
}
private struct WebIdentity:Codable,Identifiable,Equatable {
    let id:UUID, group:String, number:Int
    var alias:String? = nil
    var label:String{ alias ?? "独立账号 \(number)" }
    var folder:URL { FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/AIQuotaMenu/Accounts/\(group)-\(id.uuidString)",isDirectory:true) }
}
private struct AccountMessage:Decodable {
    let event:String,job:UUID?,report:Report?
}
@MainActor private final class AccountChannel {
    let process:Process
    private let input=Pipe(),output=Pipe()
    var ready=false,closing=false
    init?(_ item:WebIdentity){
        guard let p=Worker.job(["--account",item.group,item.id.uuidString]) else{return nil}
        process=p;p.standardInput=input;p.standardOutput=output
    }
    func start(_ deliver:@escaping @MainActor (AccountMessage?)->Void)throws{
        try process.run()
        let pipe=output.fileHandleForReading
        DispatchQueue.global(qos:.utility).async {
            var buffer=Data()
            while true {
                let d=pipe.availableData;if d.isEmpty {break};buffer.append(d)
                if buffer.count>262144 {break}
                while let nl=buffer.firstIndex(of:10){
                    let line=Data(buffer[..<nl]);buffer.removeSubrange(...nl)
                    if let msg=try? JSONDecoder().decode(AccountMessage.self,from:line){DispatchQueue.main.async{deliver(msg)}}
                }
            }
            DispatchQueue.main.async{deliver(nil)}
        }
    }
    func send(_ value:[String:Any])->Bool{
        guard process.isRunning,let data=try? JSONSerialization.data(withJSONObject:value) else{return false}
        do{try input.fileHandleForWriting.write(contentsOf:data+Data([10]));return true}catch{return false}
    }
    func close(){
        // A worker can still be awaiting a discarded query. Do not wait for readline EOF.
        try? input.fileHandleForWriting.close()
        if ready && process.isRunning {process.terminate()}
        closing=true;ready=false
    }
}
private enum ProfileCleanup {
    static var root:URL {FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/AIQuotaMenu/Accounts",isDirectory:true)}
    static func move(_ files:[URL],root:URL,trash:(URL)throws->Void)throws {
        let fm=FileManager.default
        let base=root.standardizedFileURL
        guard base.resolvingSymlinksInPath().path==base.path else{throw CocoaError(.fileWriteNoPermission)}
        var verified=[URL]()
        for f in files {
            let name=f.lastPathComponent
            guard f.deletingLastPathComponent().standardizedFileURL.path==base.path,
                let split=name.firstIndex(of:"-"),["google","openai"].contains(String(name[..<split])),
                UUID(uuidString:String(name[name.index(after:split)...])) != nil else{throw CocoaError(.fileWriteNoPermission)}
            let attrs:[FileAttributeKey:Any]
            do{attrs=try fm.attributesOfItem(atPath:f.path)}catch let e as CocoaError where e.code == .fileReadNoSuchFile {continue}
            guard attrs[.type] as? FileAttributeType == .typeDirectory,
                (attrs[.ownerAccountID] as? NSNumber)?.uint32Value == getuid(),
                f.resolvingSymlinksInPath().path==f.standardizedFileURL.path,
                try !fm.contentsOfDirectory(atPath:f.path).contains(where:{$0.hasPrefix("Singleton")}) else{throw CocoaError(.fileWriteNoPermission)}
            verified.append(f)
        }
        for f in verified {try trash(f)}
    }
}
@MainActor private final class Monitor: ObservableObject {
    // A single opt-in record, never inferred from v1 settings or installed clients.
    private static let consentKey="privacy.v2.sources"
    private static var saved:Set<String> { Set(UserDefaults.standard.stringArray(forKey:consentKey) ?? []) }
    @Published var allowed=Monitor.saved
    @Published var editingPrivacy=Monitor.saved.isEmpty
    @Published private(set) var language = AppLanguage.saved(in: UserDefaults.standard)
    var languageChanged: ((AppLanguage) -> Void)?
    func setLanguage(_ selection: AppLanguage) {
        UserDefaults.standard.set(selection.rawValue, forKey: AppLanguage.key)
        guard selection != language else { return }
        language = selection
        languageChanged?(language)
    }
    @Published var draft=Monitor.saved
    @Published var draftAuto=false
    @Published var confirmReset=false
    var shared:Bool { allowed.contains("sharedChrome") }
    var web:Bool { enabled.contains(where:{$0.browser}) }
    func hasGroup(_ group:String)->Bool { !allowed.isDisjoint(with:related(group)) }
    var canEdit:Bool { jobs.isEmpty && accountJobs.isEmpty && running.isEmpty && rewardJob==nil }
    var hasWindows:Bool { !channels.isEmpty }
    func privacy(){draft=allowed;draftAuto=auto;confirmReset=false;editingPrivacy=true}
    func cancelPrivacy(){confirmReset=false;draft=allowed;draftAuto=auto;editingPrivacy=allowed.isEmpty}
    func applyPrivacy(){
        guard canEdit else {toast("请等当前任务结束后再保存");return}
        let known=Set(Source.list.map(\.id)+rewardDefaults.map(\.id)+["sharedChrome","backgroundProfiles"])
        var next=draft.intersection(known)
        if !next.contains("sharedChrome") {next.subtract(Source.sharedOnly)}
        if next.isDisjoint(with:googleIDs+openaiIDs) {next.remove("backgroundProfiles")}
        if next.subtracting(["sharedChrome","backgroundProfiles"]).isEmpty {next=[]}
        let changed=next.symmetricDifference(allowed)
        allowed=next;draft=next;UserDefaults.standard.set(next.sorted(),forKey:Self.consentKey)
        for group in ["google","openai"] {
            if !changed.isDisjoint(with:related(group)) || changed.contains("sharedChrome") {resetGroup(group)}
            if !hasGroup(group) {
                for item in accounts where item.group==group {channels[item.id]?.close()}
            }
        }
        for k in changed {reports[k]=nil;lastAttempt[k]=nil;failures[k]=nil;paused[k]=nil}
        if changed.contains("backgroundProfiles") {
            for group in ["google","openai"] where current[group] != nil {resetGroup(group)}
        }
        savePauses();restorePausedReports()
        if !allowed.contains("googleBenefits") {setGoogleAlerts(false)}
        for (i,item) in rewardDefaults.enumerated() where !allowed.contains(item.id) {
            rewards[i]=item;UserDefaults.standard.removeObject(forKey:"checkIn.confirmed."+item.id)
        }
        auto=draftAuto && !enabled.isEmpty
        UserDefaults.standard.set(auto,forKey:"refresh.v2.auto")
        googlePanel=allowed.contains("googleBenefits") || allowed.isDisjoint(with:rewardDefaults.map(\.id))
        editingPrivacy=next.isEmpty;confirmReset=false;scope = enabled.isEmpty && !next.isEmpty ? .rewards : .sources
        notice="";lastManual = .distantPast
        tick()
    }
    func clearPrivateData(){
        guard confirmReset,editingPrivacy,canEdit,!hasWindows else {toast("请先关闭独立窗口并等检查结束");return}
        do {
            // Only move this install's registered profiles, never the user's default browser.
            try ProfileCleanup.move(accounts.map(\.folder),root:ProfileCleanup.root) { f in
                try FileManager.default.trashItem(at:f,resultingItemURL:nil)
            }
        } catch {toast("资料未全部移除，请退出独立 Chrome 后重试");return}
        let d=UserDefaults.standard
        for k in [Self.consentKey,AppLanguage.key,"refresh.v2.auto","localWebProfiles","activeWeb.openai","activeWeb.google","manualOnly","webOff","googleBenefitAlerts","alerts.v2"] {d.removeObject(forKey:k)}
        language = AppLanguage.saved(in: d)
        languageChanged?(language)
        for r in rewardDefaults {for prefix in ["autoClaim.","reward.v2.","checkIn.confirmed."] {d.removeObject(forKey:prefix+r.id)}}
        accounts=[];current=[:];sessionState=[:];pendingRemove=nil;renameID=nil;nickname=""
        resetGroup("google");resetGroup("openai");reports=[:];lastAttempt=[:];closedProfiles=[];returned=[]
        failures=[:];paused=[:];draftAuto=false;d.removeObject(forKey:Self.pauseKey)
        rewards=rewardDefaults;googleAlerts=false
        allowed=[];draft=[];auto=false;scope = .all;confirmReset=false;googlePanel=true
        // Reset must never register a login item, even if macOS changed its state.
        var loginWarning=false
        if login {
            if SMAppService.mainApp.status == .enabled {do {try SMAppService.mainApp.unregister()} catch {loginWarning=true}}
            login=SMAppService.mainApp.status == .enabled
        }
        if Bundle.main.bundleIdentifier != nil {
            let center=UNUserNotificationCenter.current();center.removeAllDeliveredNotifications();center.removeAllPendingNotificationRequests()
        }
        toast(loginWarning || login ? "本地数据已清除，请在系统设置核对登录项" : "授权和记录已清除，独立资料如存在已移至废纸篓")
    }

    @Published var accounts:[WebIdentity] = {
        guard let raw=UserDefaults.standard.data(forKey:"localWebProfiles"),let list=try? JSONDecoder().decode([WebIdentity].self,from:raw) else{return []}
        var seen=Set<UUID>()
        return list.filter{["google","openai"].contains($0.group) && $0.number>0 && $0.number<10000 && seen.insert($0.id).inserted}
    }()
    @Published var current:[String:UUID]=[:]
    @Published var sessionState:[UUID:String]=[:]
    @Published var pendingRemove:UUID?
    @Published var renameID:UUID?
    @Published var nickname=""
    func rename(_ item:WebIdentity){
        guard renameID==item.id, let idx=accounts.firstIndex(where:{$0.id==item.id}) else{return}
        let name=String(nickname.trimmingCharacters(in:.whitespacesAndNewlines).prefix(12))
        guard !name.contains("@"), !name.contains("://") else{toast("只需填昵称，不要填邮箱或网址");return}
        guard name.isEmpty || !accounts.contains(where:{$0.id != item.id && $0.group==item.group && $0.label==name}) else{toast("这个名字已在使用");return}
        accounts[idx].alias=name.isEmpty ? nil : name;storeAccounts();renameID=nil;nickname=""
    }
    private var channels:[UUID:AccountChannel]=[:]
    private var closedProfiles=Set<UUID>()
    private var returned=Set<UUID>()
    private var accountJobs:[UUID:UUID]=[:]
    private func storeAccounts(){
        if let raw=try? JSONEncoder().encode(accounts){UserDefaults.standard.set(raw,forKey:"localWebProfiles")}
    }
    func selectedAccount(_ group:String)->WebIdentity?{accounts.first{$0.group==group && $0.id==current[group]}}
    private func resetGroup(_ group:String){
        for id in related(group){reports.removeValue(forKey:id);lastAttempt.removeValue(forKey:id);owner.removeValue(forKey:id);running.remove(id);failures[id]=nil}
        if group=="google" {googleSlot=nil;announced.removeAll()}
        pinned[group]=nil;pendingRemove=nil;renameID=nil;nickname=""
        restorePausedReports()
    }
    private func changeGroup(_ group:String,_ item:WebIdentity?){
        if let old=current[group] {returned.remove(old)}
        for id in related(group){paused[id]=nil}
        savePauses()
        resetGroup(group);current[group]=item?.id
        UserDefaults.standard.set(item?.id.uuidString,forKey:"activeWeb."+group)
    }
    func addAccount(_ group:String){
        guard !editingPrivacy,hasGroup(group),!busy(group),["google","openai"].contains(group) else{return}
        let numbers=Set(accounts.filter{$0.group==group}.map(\.number))
        guard let i=(1...99).first(where:{!numbers.contains($0)}) else {toast("请先移除不再使用的账号");return}
        let item=WebIdentity(id:UUID(),group:group,number:i)
        accounts.append(item);storeAccounts();loginAccount(item)
    }
    func loginAccount(_ item:WebIdentity,showLogin:Bool=true){
        guard !editingPrivacy,hasGroup(item.group),accounts.contains(item),!busy(item.group) else{return}
        if current[item.group]==item.id && !showLogin && channels[item.id] != nil {return}
        changeGroup(item.group,item)
        closedProfiles.remove(item.id)
        if let ch=channels[item.id] {
            if showLogin {_ = ch.send(["action":"login"]);sessionState[item.id]=auto ? "等待登录" : "登录后点核对"}
            if auto && ch.ready {refresh(one:pair(item.group))}
            return
        }
        guard let channel=AccountChannel(item) else{sessionState[item.id]="缺少 Node";return}
        sessionState[item.id]="正在打开…";channels[item.id]=channel
        do{
            try channel.start{[weak self,weak channel] msg in
                guard let self,let channel,self.channels[item.id]===channel else{return}
                guard let msg else {
                    self.channels[item.id]=nil;self.closedProfiles.insert(item.id);self.returned.remove(item.id)
                    self.sessionState[item.id]=(channel.ready || channel.closing) ? "已关闭 · 点打开重连" : "打开失败 · 检查 Chrome"
                    for id in self.accountJobs.filter({$0.value==item.id}).map(\.key){self.accountJobs[id]=nil;self.finish(id,self.related(item.group))}
                    if self.current[item.group]==item.id{self.resetGroup(item.group)}
                    return
                }
                if msg.event=="ready" {
                    guard !channel.closing else{if channel.process.isRunning{channel.process.terminate()};return}
                    channel.ready=true;self.sessionState[item.id]=self.auto ? "核对中…" : "登录后点核对"
                    if self.current[item.group]==item.id {
                        self.resetGroup(item.group)
                        if self.auto {self.refresh(one:self.pair(item.group))}
                    }
                    return
                }
                if msg.event=="returned" {
                    guard self.auto,!self.editingPrivacy,channel.ready,self.current[item.group]==item.id else{return}
                    self.returned.insert(item.id);self.resumeAfterLogin(item)
                    return
                }
                if msg.event=="failed" {self.toast("请核对独立窗口和页面状态");return}
                guard let job=msg.job,self.accountJobs[job]==item.id else{return}
                if msg.event=="done" {self.accountJobs[job]=nil;self.finish(job,self.related(item.group));self.resumeAfterLogin(item);return}
                if msg.event=="report",var r=msg.report,self.current[item.group]==item.id,self.owner[r.id]==job,self.related(item.group).contains(r.id){
                    r.sessionScope=item.id.uuidString;r.profileOptions=[]
                    self.accept(r,job)
                    self.sessionState[item.id]=r.useful ? "网页已核对 · "+stamp(r.date) : (r.error ?? "网页待核实")
                }
            }
        }catch{channels[item.id]=nil;sessionState[item.id]="无法打开登录窗口"}
    }
    private func pair(_ group:String)->String {group=="google" ? "googlePair" : "openaiPair"}
    private func resumeAfterLogin(_ item:WebIdentity){
        guard !busy(item.group),returned.remove(item.id) != nil,auto,!editingPrivacy,
              current[item.group]==item.id,online(item) else{return}
        // Exactly one read following a visible sign-in redirect, never a retry timer.
        refresh(force:true,one:pair(item.group))
    }
    func checkAccount(_ group:String){
        guard !editingPrivacy,hasGroup(group),!busy(group) else{return}
        refresh(force:true,one:pair(group),align:true)
    }
    func closeAccount(_ item:WebIdentity){
        guard !busy(item.group) else{return}
        channels[item.id]?.close();sessionState[item.id]="正在关闭…"
    }
    func removeAccount(_ item:WebIdentity){
        guard accounts.contains(item),pendingRemove==item.id,channels[item.id]==nil,!busy(item.group) else{return}
        do {try ProfileCleanup.move([item.folder],root:ProfileCleanup.root){try FileManager.default.trashItem(at:$0,resultingItemURL:nil)}}
        catch {toast("未移除，请先退出独立 Chrome 并核对目录");return}
        if current[item.group]==item.id {changeGroup(item.group,nil)}
        accounts.removeAll{$0.id==item.id};sessionState[item.id]=nil;pendingRemove=nil;storeAccounts();toast("已移除。浏览器资料如存在已移到废纸篓")
    }
    func online(_ item:WebIdentity)->Bool {channels[item.id]?.ready==true}
    func opened(_ item:WebIdentity)->Bool {channels[item.id] != nil}
    private func managedRead(_ group:String,_ id:UUID,_ ids:[String]){
        guard !editingPrivacy,current[group]==id,!ids.isEmpty,ids.allSatisfy({allowed.contains($0) && related(group).contains($0)}) else{return}
        let job=UUID()
        guard let ch=channels[id],ch.ready,ch.send(["action":"read","ids":ids,"job":job.uuidString]) else{
            for key in ids {reports[key] = .failed(key,"请在「来源」打开独立账号");lastAttempt[key]=Date()};return
        }

        running.formUnion(ids);accountJobs[job]=id;for key in ids{owner[key]=job}
        DispatchQueue.main.asyncAfter(deadline:.now()+68){[weak self] in
            guard let self,self.accountJobs.removeValue(forKey:job) != nil else{return}
            self.finish(job,ids)
        }
    }
    private func managedOpen(_ key:String,_ path:String="")->Bool{
        let group=["openaiAPI","overview","openaiPlan","chatgpt"].contains(key) ? "openai" : "google"
        guard let id=current[group] else{return false}
        if !web || channels[id]?.ready != true || channels[id]?.send(["action":"open","key":key,"path":path]) != true {toast("请在「来源」打开这个独立账号")}
        return true
    }
    @Published var reports:[String:Report]=[:]
    @Published var running=Set<String>()
    @Published var scope:Scope = .all
    @Published var now=Date()
    @Published var expanded=false
    @Published var notice=""
    static func shouldAutoStart(_ args:[String]) -> Bool {
        !args.contains("--verify-layout") && !saved.isEmpty && UserDefaults.standard.bool(forKey:"refresh.v2.auto")
    }
    @Published var auto = Monitor.shouldAutoStart(CommandLine.arguments)
    @Published var login = SMAppService.mainApp.status == .enabled
    @Published var googlePanel=true
    @Published var pinned:[String:String]=[:]
    @Published var googleSlot:Int?=nil
    private let googleIDs=["googleBenefits","geminiAPI","gemini"]
    private let openaiIDs=["openaiAPI","chatgpt"]
    func related(_ group:String)->[String]{group=="google" ? googleIDs : openaiIDs}
    func busy(_ group:String)->Bool{!running.isDisjoint(with:related(group)) || backgroundJobs.values.contains(group)}
    func groupReport(_ group:String)->Report?{
        related(group).compactMap{reports[$0]}.filter{$0.profileOptions != nil}.max{$0.checkedAt<$1.checkedAt}
    }
    private func configure(_ p:Process){
        var env=p.environment ?? [:]
        env["AQ_GOOGLE_CONTEXT"]=pinned["google"];env["AQ_OPENAI_CONTEXT"]=pinned["openai"]
        env["AQ_GOOGLE_SLOT"]=googleSlot.map{String($0)};p.environment=env
    }
    func select(_ group:String,context:String?,slot:Int?=nil){
        guard !editingPrivacy,hasGroup(group),shared,!busy(group) else{return}
        changeGroup(group,nil)
        pinned[group]=context
        if group=="google" {googleSlot=slot}
        if auto {checkAccount(group)} else {toast("已切换，点核对或 ↻ 刷新")}
    }
    func showGoogle(){
        guard auto,!editingPrivacy,allowed.contains("googleBenefits"),!audit,!busy("google") else{return}
        if googleCheckDue(at:Date()) {
            refresh(googleOnly:true)
        }
    }

    func googleCheckDue(at time:Date) -> Bool {
        googleIDs.filter {allowed.contains($0) && paused[$0]==nil}.contains {id in
            guard let checked=lastAttempt[id] else{return true}
            return checked > time || time.timeIntervalSince(checked)>60
        }
    }
    @Published var googleAlerts=Monitor.saved.contains("googleBenefits") && UserDefaults.standard.bool(forKey:"alerts.v2")
    private var announced=Set<String>()
    var audit=CommandLine.arguments.contains("--verify-grants")
    @Published var rewards = rewardDefaults
    @Published var rewardRunning = Set<String>()
    private var rewardJob:Process?
    var pendingCheckIns:[RewardItem] {rewards.filter{allowed.contains($0.id) && $0.daily && !$0.confirmed}}
    func updateCheckInDay(_ time:Date){
        for (i,item) in rewardDefaults.enumerated() where item.daily && allowed.contains(item.id) {
            if rewards[i].current(at:time) {continue}
            let key="checkIn.confirmed."+item.id
            let checkedAt=UserDefaults.standard.double(forKey:key)
            if checkedAt>0 && Calendar.autoupdatingCurrent.isDate(time,inSameDayAs:Date(timeIntervalSince1970:checkedAt)) {
                var receipt=item;receipt.state="checked";receipt.detail="本机今日已确认签到";receipt.checkedAt=checkedAt
                rewards[i]=receipt
            } else if rewards[i].checkedAt != nil || checkedAt>0 {
                rewards[i]=item;UserDefaults.standard.removeObject(forKey:key)
            }
        }
    }
    private var jobs:[UUID:Process]=[:]
    private var backgroundJobs:[UUID:String]=[:]
    private var lastAttempt:[String:Date]=[:]
    private static let pauseKey="sync.v2.paused"
    private(set) var paused=(UserDefaults.standard.dictionary(forKey:Monitor.pauseKey) as? [String:Double] ?? [:]).filter{Monitor.saved.contains($0.key)}
    private var failures=[String:Int]()
    private func savePauses(){
        if paused.isEmpty {UserDefaults.standard.removeObject(forKey:Self.pauseKey)}
        else {UserDefaults.standard.set(paused,forKey:Self.pauseKey)}
    }
    private func restorePausedReports(){
        for source in enabled where reports[source.id]==nil {
            guard let time=paused[source.id] else{continue}
            var r=Report(id:source.id,checkedAt:time,rows:nil,sub:nil,note:nil,error:"同步已暂停，验证后单独刷新",stale:nil)
            r.authRequired=true;reports[source.id]=r
        }
    }
    // Persist only the blocked source and attempt time, never a balance or browser identity.
    func record(_ report:Report){
        let id=report.id
        guard enabled.contains(where:{$0.id==id}) else{return}
        lastAttempt[id]=Date()
        if report.authRequired==true {paused[id]=report.checkedAt;savePauses()}
        else if paused.removeValue(forKey:id) != nil {savePauses()}
        failures[id]=report.error == nil ? nil : min(5,(failures[id] ?? 0)+1)
        reports[id]=report
    }
    func due(_ source:Source,at time:Date,opening:Bool=false,benefits:Bool=false)->Bool {
        let id=source.id
        if let blocked=paused[id] {
            // A new CLI authorization can resume that one source. Never read the file.
            guard id=="grok",let attrs=try? FileManager.default.attributesOfItem(atPath:FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".grok/auth.json").path),
                  let modified=attrs[.modificationDate] as? Date else{return false}
            return floor(modified.timeIntervalSince1970)>blocked && modified<=time
        }
        guard let old=reports[id] else{return true}
        let age=time.timeIntervalSince(old.date)
        if age<0 {return true}
        if let error=old.error {
            if error=="读取受限，稍后再试" {return age>=1800}
            if ["查询超时","未连接 Chrome 9222","接口暂不可用","本次读取失败","页面未返回额度","用量页加载超时"].contains(error){
                let backoff=[60.0,120,240,480,900]
                return age>=min(source.interval,backoff[(failures[id] ?? 1)-1])
            }
            return age >= (old.absent ? 300 : source.interval)
        }
        if old.stale==true || old.previousWindow==true {return age>=source.interval}
        // A window crossing warrants one prompt refresh, not a once-a-minute loop
        // if the server continues to publish the previous window.
        if old.rows?.contains(where:{$0.unavailable != true && !$0.expired(old.date) && $0.expired(time)})==true {return true}
        if benefits {return age>60}
        return age >= (opening && old.useful ? 90 : source.interval)
    }
    func canResume(_ item:WebIdentity)->Bool {
        auto && !editingPrivacy && allowed.contains("backgroundProfiles") && hasGroup(item.group) &&
            selectedAccount(item.group)?.id==item.id && !closedProfiles.contains(item.id) && !opened(item)
    }
    private var owner:[String:UUID]=[:]
    private var timer: Timer?
    private var lastManual=Date.distantPast
    private var tipTimer: Timer?
    var enabled:[Source] { Source.list.filter { allowed.contains($0.id) && (shared || !Source.sharedOnly.contains($0.id)) } }
    var selected:[Source] { enabled.filter { $0.id != "googleBenefits" && (scope == .all || scope == .sources || $0.scope==scope) && (scope == .sources || reports[$0.id]?.absent != true) } }
    var catalog:[Source] {
        let priority=["geminiAPI","openaiAPI","grokWeb","grok","workbuddy","kimiWeb","kimi","minimax"]
        return priority.compactMap { id in enabled.first(where:{$0.id==id}) } + enabled.filter { $0.id != "googleBenefits" && !priority.contains($0.id) }
    }
    var active:[Source] { selected.filter { reports[$0.id]?.useful == true } }
    var pending:[Source] { selected.filter { reports[$0.id]?.useful != true } }
    var refreshDisabled: Bool { enabled.isEmpty || !running.isEmpty || now.timeIntervalSince(lastManual) < 12 }
    var latest: Date? { selected.compactMap { reports[$0.id]?.date }.max() }
    var latestReward: Date? { rewards.compactMap { $0.checkedAt }.max().map { Date(timeIntervalSince1970:$0) } }
    func begin(){
        if !editingPrivacy && enabled.isEmpty && !allowed.isDisjoint(with:rewardDefaults.map(\.id)) {scope = .rewards;googlePanel=false}
        for group in ["google","openai"] {
            if let raw=UserDefaults.standard.string(forKey:"activeWeb."+group),let v=UUID(uuidString:raw),accounts.contains(where:{$0.id==v && $0.group==group}) {current[group]=v}
        }
        for item in rewardDefaults {UserDefaults.standard.removeObject(forKey:"reward.v2."+item.id)}
        restorePausedReports()
        updateCheckInDay(now)
        if auto && !editingPrivacy {refresh()}
        timer=Timer.scheduledTimer(withTimeInterval:15,repeats:true){ [weak self] _ in Task { @MainActor in self?.tick() } };timer?.tolerance=2
    }
    func tick(){now=Date();updateCheckInDay(now);if auto {refresh()}}
    func stop(){timer?.invalidate();for ch in channels.values {ch.close()};for p in jobs.values where p.isRunning {p.terminate()};if let p=rewardJob,p.isRunning {p.terminate()}}
    func toast(_ text:String){notice=text;tipTimer?.invalidate();tipTimer=Timer.scheduledTimer(withTimeInterval:4,repeats:false){ [weak self] _ in Task { @MainActor in self?.notice="" } }}
    func toggleLogin(){
        do { if SMAppService.mainApp.status == .enabled {try SMAppService.mainApp.unregister()}else{try SMAppService.mainApp.register()} }
        catch { toast("请在系统设置的登录项中检查权限") }
        login=SMAppService.mainApp.status == .enabled
        if SMAppService.mainApp.status == .requiresApproval { toast("请在系统设置中允许登录项");SMAppService.openSystemSettingsLoginItems() }
    }
    func toggleAuto(){
        guard !editingPrivacy,!enabled.isEmpty else{return}
        auto.toggle();UserDefaults.standard.set(auto,forKey:"refresh.v2.auto")
        toast(auto ? "已开启自动刷新" : "已暂停自动同步");tick()
    }
    func manual(){
        guard !refreshDisabled else{return}
        lastManual=Date();refresh(force:true,align:true)
        if running.isEmpty && !paused.isEmpty {toast("请在验证后单独刷新暂停的来源")}
    }
    func refresh(force:Bool=false,onlyWeb:Bool=false,opening:Bool=false,one:String?=nil,align:Bool=false,googleOnly:Bool=false){
        now=Date()
        guard !editingPrivacy,!allowed.isEmpty,force || auto else{return}
        var requested=enabled.filter { s in
            if googleOnly && !googleIDs.contains(s.id) {return false}
            if let filter=one,filter != s.id && !(filter=="googlePair" && googleIDs.contains(s.id)) && !(filter=="openaiPair" && openaiIDs.contains(s.id)){return false}
            if running.contains(s.id) || (onlyWeb && !s.browser) {return false}
            // Refresh-all is not permission to reopen a blocked login flow. A
            // targeted check or a detected login return is an explicit retry.
            if force && (one != nil || paused[s.id]==nil) {return true}
            return due(s,at:now,opening:opening,benefits:googleOnly)
        }.map(\.id)
        // Never route an explicitly selected profile to the shared browser, even if offline.
        for group in ["google","openai"] {
            let own=requested.filter{related(group).contains($0)}
            guard let active=current[group] else{
                if !shared {
                    requested.removeAll{related(group).contains($0)}
                    for id in own {reports[id] = .failed(id,"请在「来源」添加独立账号");lastAttempt[id]=Date()}
                }
                continue
            }
            requested.removeAll{related(group).contains($0)}
            guard !own.isEmpty else{continue}
            if busy(group) {if force {toast("该账号正在核对，请稍候")};continue}
            if let item=selectedAccount(group),canResume(item){
                launch(own,args:["--sync-account",group,active.uuidString],profile:item)
            }else if channels[active]==nil || channels[active]?.ready==true {
                managedRead(group,active,own)
            }
        }
        // Background updates (including a sign-in return) never activate a window.
        launch(requested,args:["--menu"] + (align ? ["--align"] : []))
    }
    private func launch(_ ids:[String],args:[String],profile:WebIdentity?=nil){
        guard !ids.isEmpty else{return}
        guard let p=Worker.job(args+ids) else {for id in ids {record(.failed(id,"未找到 Node 或数据组件"))};return}
        if profile==nil {configure(p)}
        let jobID=UUID(), pipe=Pipe();p.standardOutput=pipe
        do {try p.run()} catch {for id in ids {record(.failed(id,"无法启动查询"))};return}
        if let profile {backgroundJobs[jobID]=profile.group;sessionState[profile.id]="核对中…"}
        running.formUnion(ids);jobs[jobID]=p;for id in ids {owner[id]=jobID}
        DispatchQueue.global(qos:.utility).asyncAfter(deadline:.now()+62){ if p.isRunning {p.terminate()} }
        DispatchQueue.global(qos:.utility).async { [weak self] in
            let read=pipe.fileHandleForReading
            var buffer=Data()
            while true {
                let data=read.availableData;if data.isEmpty {break};buffer.append(data)
                if buffer.count>262144 {p.terminate();break}
                while let newline=buffer.firstIndex(of:10){
                    let line=Data(buffer[..<newline]);buffer.removeSubrange(...newline)
                    if let item=try? JSONDecoder().decode(Report.self,from:line),ids.contains(item.id),profile==nil || item.sessionScope==profile?.id.uuidString {
                        DispatchQueue.main.async { [weak self] in self?.accept(item,jobID) }
                    }
                }
            }
            p.waitUntilExit();DispatchQueue.main.async { [weak self] in
                guard let self else{return}
                self.backgroundJobs[jobID]=nil
                if let profile,ids.contains(where:{self.owner[$0]==jobID}) {
                    // Failed or locked profile: do not repeatedly relaunch Chrome.
                    self.closedProfiles.insert(profile.id)
                    self.sessionState[profile.id]="已关闭 · 点打开重连"
                }else if let profile {
                    let results=ids.compactMap{self.reports[$0]}
                    let verified=results.first(where:{$0.useful}).map{"网页已核对 · "+stamp($0.date)}
                    self.sessionState[profile.id]=results.first(where:{$0.authRequired==true})?.error ?? verified ?? results.first?.error
                }
                self.finish(jobID,ids)
            }
        }
    }
    private func accept(_ report:Report,_ job:UUID){
        guard (jobs[job] != nil || accountJobs[job] != nil), owner[report.id]==job else{return}
        owner.removeValue(forKey:report.id)
        if enabled.contains(where:{$0.id==report.id}) {
            // Never show a previous balance after an account or window mismatch.
            if googleIDs.contains(report.id) || openaiIDs.contains(report.id) {
                let group=googleIDs.contains(report.id) ? "google" : "openai"
                for id in related(group) where id != report.id {
                    if let old=reports[id],old.sessionScope != nil || old.useful,old.sessionScope != report.sessionScope || old.slot != report.slot {
                        reports.removeValue(forKey:id);lastAttempt.removeValue(forKey:id)
                    }
                }
            }
            record(report);restorePausedReports()
            if googleAlerts && !audit && (report.id=="googleBenefits" || report.id=="geminiAPI") && report.error==nil && report.stale != true {
                var offers=(report.rows ?? []).filter{$0.offer==true}.map(\.label)
                if report.offer==true {offers.append("AI Studio 月赠")}
                for title in offers where announced.insert((report.sessionScope ?? "")+String(report.slot ?? 0)+title).inserted {notify("Google · "+title,"发现领取入口，请在「领取 → Google 权益」确认资格。")}
            }
        }
        now=Date();running.remove(report.id)
    }
    private func finish(_ job:UUID,_ ids:[String]){
        jobs.removeValue(forKey:job)
        for id in ids where owner[id] == job {owner.removeValue(forKey:id);running.remove(id);record(.failed(id,"本次读取失败"))}
        now=Date()
    }
    private func requestNotifications(){UNUserNotificationCenter.current().requestAuthorization(options:[.alert,.sound]){_,_ in}}
    private func notify(_ title:String,_ body:String){
        let c=UNMutableNotificationContent();c.title=language.text(title);c.body=language.text(body)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier:UUID().uuidString,content:c,trigger:nil))
    }
    // No timer, menu-open or tab change may start a desktop client. Only an
    // explicit action from one authorized row can reach this helper.
    func checkReward(_ id:String,claim:Bool){
        guard !editingPrivacy,!audit,rewardJob==nil,allowed.contains(id),
              let template=rewardDefaults.first(where:{$0.id==id}) else{return}
        func failed(_ message:String){
            var result=template;result.state="error";result.detail=message;result.checkedAt=Date().timeIntervalSince1970
            replaceReward(result)
        }
        guard let p=Worker.rewardsJob([claim ? "claim" : "status",id]) else {failed("未找到领取组件");return}
        let pipe=Pipe();p.standardOutput=pipe
        do{try p.run()}catch{failed("无法启动领取检查");return}
        rewardJob=p;rewardRunning.insert(id)
        DispatchQueue.global(qos:.utility).asyncAfter(deadline:.now()+92){if p.isRunning {p.terminate()}}
        DispatchQueue.global(qos:.utility).async { [weak self] in
            let data=pipe.fileHandleForReading.readDataToEndOfFile();p.waitUntilExit()
            let snap=try? JSONDecoder().decode(RewardSnapshot.self,from:data)
            DispatchQueue.main.async { [weak self] in
                guard let self else{return}
                self.rewardRunning.remove(id);self.rewardJob=nil;self.now=Date()
                guard p.terminationStatus==0,let snap,snap.items.count==1,let item=snap.items.first,item.id==id,
                      item.kind==template.kind,item.checkedAt != nil else{failed("领取检查超时，请重试");return}
                self.replaceReward(item)
            }
        }
    }
    func replaceReward(_ item:RewardItem){
        guard allowed.contains(item.id),let i=rewardDefaults.firstIndex(where:{$0.id==item.id}) else{return}
        rewards[i]=item
        if item.daily {
            let key="checkIn.confirmed."+item.id
            if item.confirmed && item.current(at:now) {UserDefaults.standard.set(item.checkedAt,forKey:key)}
            else {UserDefaults.standard.removeObject(forKey:key)}
        }
    }
    func checkGoogle(){
        guard allowed.contains("googleBenefits") else{return}
        refresh(force:true,one:"googlePair",align:true)
    }
    func setGoogleAlerts(_ value:Bool){
        guard !value || allowed.contains("googleBenefits") else{return}
        googleAlerts=value;UserDefaults.standard.set(value,forKey:"alerts.v2")
        if value {requestNotifications();if auto {showGoogle()}}
    }
    func portal(_ key:String,path:String=""){
        let source=["openaiPlan","overview","openaiAPI"].contains(key) ? "openaiAPI" : "googleBenefits"
        guard !editingPrivacy,allowed.contains(source) else{toast("请先授权该来源");return}
        if managedOpen(key,path){return}
        guard shared else {scope = .sources;toast("请添加独立账号");return}
        guard let p=Worker.job(["open",key,path]) else {toast("未找到网页读取组件");return}
        configure(p)
        p.terminationHandler={ [weak self] proc in
            if proc.terminationStatus != 0 {DispatchQueue.main.async {self?.toast("请检查账号选择和 Chrome 连接")}}
        }
        do {try p.run()}catch{toast("无法打开官网")}
    }
    func open(_ s:Source){
        guard !editingPrivacy,enabled.contains(where:{$0.id==s.id}) else{return}
        if (googleIDs.contains(s.id) || openaiIDs.contains(s.id)) && managedOpen(s.id){return}
        if s.browser && !shared {scope = .sources;toast("请添加独立账号");return}
        if let text=s.url, let u=URL(string:text){
            if s.browser, let p=Worker.job(["open",s.id]){
                configure(p)
                p.terminationHandler={proc in if proc.terminationStatus != 0 {DispatchQueue.main.async{if s.grant || s.id=="chatgpt" || s.id=="gemini" {self.toast("请检查对应的 Chrome 账单窗口")}else{NSWorkspace.shared.open(u)}}}}
                do {try p.run();return} catch {}
            }
            NSWorkspace.shared.open(u)
        } else if let c=s.command {
            NSPasteboard.general.clearContents();NSPasteboard.general.setString(c,forType:.string);toast("已复制："+c)
        }
    }
}
// 余光 • Qingbi palette, native type and tabular values. Hue is reserved for
// remaining capacity, not service identity, usage breakdown or unverified data.
private func rgb(_ hex:Int)->Color {
    Color(.sRGB,red:Double((hex>>16)&255)/255,green:Double((hex>>8)&255)/255,blue:Double(hex&255)/255)
}
private enum Level:CaseIterable {
    case ample,normal,low,critical
    static func classify(_ n:Double?,inactive:Bool=false)->Level? {
        guard !inactive,let n,n.isFinite,(0...100).contains(n) else{return nil}
        // Same rounding as the number on screen; tiny positive balances remain <1%.
        switch n.rounded(){case 80...:return .ample;case 50...:return .normal;case 20...:return .low;default:return .critical}
    }
    var label:String {switch self{case .ample:return "充足";case .normal:return "正常";case .low:return "偏低";case .critical:return "紧张"}}
    var range:String {switch self{case .ample:return "80–100%";case .normal:return "50–79%";case .low:return "20–49%";case .critical:return "<20%"}}
    static func percentText(_ value:Double)->String {
        if value>0 && value<1 {return "<1%"}
        if value>99 && value<100 {return ">99%"}
        return "\(Int(value.rounded()))%"
    }
}
private struct Ink {
    let dark:Bool
    var primary:Color {rgb(dark ? 0xECF6F3 : 0x14302C)}
    var muted:Color {rgb(dark ? 0xA8BFBB : 0x47645F)}
    var teal:Color {rgb(dark ? 0x79D4C3 : 0x10796B)}
    var selection:Color {rgb(0x0B7064)}
    var stale:Color {rgb(dark ? 0xAFB7B9 : 0x626D70)}
    var heading:Color {dark ? primary : rgb(0x0B4F4A)}
    var surface:Color {rgb(dark ? 0x1B2424 : 0xF9FBFB)}
    var chrome:Color {rgb(dark ? 0x1E2C2B : 0xEDF6F4)}
    var track:Color {rgb(dark ? 0x354545 : 0xDDE8E6)}
    var rule:Color {rgb(dark ? 0x384745 : 0xD2E1DE)}
    var warning:Color {tone(.low)}
    func tone(_ level:Level?,bar:Bool=false)->Color {
        switch level {
        case .ample: return rgb(dark ? 0x67D2B6 : (bar ? 0x10796B : 0x0C7465))
        case .normal: return rgb(dark ? 0x80B8FF : (bar ? 0x2877C6 : 0x2363AA))
        case .low: return rgb(dark ? 0xF3BD63 : (bar ? 0xB57007 : 0x975800))
        case .critical: return rgb(dark ? 0xFF8782 : (bar ? 0xD04340 : 0xB93639))
        case nil: return stale
        }
    }
}
private struct Horizon:View {
    var body:some View {
        Canvas {ctx,size in
            let scale=min(size.width,size.height)/32
            ctx.scaleBy(x:scale,y:scale)
            ctx.fill(Path(roundedRect:CGRect(x:0,y:0,width:32,height:32),cornerRadius:9),with:.color(rgb(0x0B4F4A)))
            let sun=Path(ellipseIn:CGRect(x:10,y:7,width:12,height:12))
            ctx.fill(sun,with:.color(rgb(0xF1BE53)))
            var water=Path();water.move(to:CGPoint(x:4,y:17));water.addCurve(to:CGPoint(x:28,y:14),control1:CGPoint(x:12,y:22),control2:CGPoint(x:20,y:10))
            let style=StrokeStyle(lineWidth:2.2,lineCap:.round)
            ctx.stroke(water,with:.color(rgb(0x0B4F4A)),style:StrokeStyle(lineWidth:6))
            ctx.stroke(water,with:.color(rgb(0xE7F7F3)),style:style)
            var ripple=Path();ripple.move(to:CGPoint(x:8,y:23));ripple.addCurve(to:CGPoint(x:24,y:19),control1:CGPoint(x:15,y:25),control2:CGPoint(x:17,y:18))
            ctx.stroke(ripple,with:.color(rgb(0x6FC2B0)),style:style)
        }.accessibilityHidden(true)
    }
}
private struct LevelGuide:View {
    let language: AppLanguage
    private func tr(_ text: String) -> String { language.text(text) }
    let ink:Ink
    var body:some View {
        HStack(spacing:0){
            Text(tr("剩余")).fontWeight(.medium).foregroundStyle(ink.muted).fixedSize()
            Spacer(minLength:6)
            ForEach(Level.allCases,id:\.self){level in
                if level != .ample {Spacer(minLength:4)}
                HStack(spacing:4){
                    Circle().fill(ink.tone(level,bar:true)).frame(width:7,height:7).accessibilityHidden(true)
                    Text(tr(level.label)).fontWeight(.medium).foregroundStyle(ink.tone(level))
                    Text(level.range).monospacedDigit().foregroundStyle(ink.muted)
                }.accessibilityElement(children:.combine).fixedSize()
            }
        }.font(.system(size:11)).frame(maxWidth:.infinity).help(tr("按显示的剩余百分比分档。灰色为旧数据或待核实，已用明细不分档。"))
    }
}
private struct LevelBar:View {
    let percent:Double?,level:Level?,ink:Ink
    var body:some View {
        GeometryReader {g in
            ZStack(alignment:.leading){
                Capsule().fill(ink.track)
                if let n=percent,n>0,n<=100 {
                    Capsule().fill(ink.tone(level,bar:true)).frame(width:min(g.size.width,max(1,g.size.width*n/100)))
                }
            }
        }.frame(height:7).accessibilityHidden(true)
    }
}
private struct QuotaLine:View {
    let language: AppLanguage
    private func tr(_ text: String) -> String { language.text(text) }
    let row:Metric, now:Date, old:Bool, ink:Ink
    var body:some View {
        let expired=row.expired(now) || row.unavailable==true
        let n=expired ? nil : row.percent
        let level=Level.classify(n,inactive:old)
        let color=old || expired ? ink.stale : row.negative==true ? ink.tone(.critical) : n==nil ? ink.primary : ink.tone(level)
        let reset=row.resetLabel(now)
        let tag=expired ? "待核实" : old ? "旧数据" : n==0 ? "已用完" : (level?.label ?? "")
        let value=expired ? "—" : row.display
        let remaining = expired ? "" : tr("剩余") + (language == .english ? " " : "") + tr(value)
        let description = [tr(row.label),tr(tag),remaining,tr(reset)].filter{!$0.isEmpty}.joined(separator:language == .english ? ", " : "，")
        HStack(spacing:8){
            Text(tr(row.label)).font(.system(size:12.5)).lineLimit(2).fixedSize(horizontal:false,vertical:true).frame(width:128,alignment:.leading)
            if row.percent != nil {
                LevelBar(percent:n,level:level,ink:ink)
                HStack(spacing:2){
                    if level == .critical {Image(systemName:n==0 ? "minus.circle.fill" : "exclamationmark.triangle.fill").font(.system(size:10))}
                    Text(tr(value)).font(.system(size:14,weight:.semibold)).monospacedDigit()
                }.foregroundStyle(color).frame(width:56,alignment:.trailing).lineLimit(1)
            } else {
                Spacer(minLength:0)
                Text(tr(value)).font(.system(size:14,weight:.semibold)).monospacedDigit().foregroundStyle(color).lineLimit(2)
            }
            ViewThatFits(in:.horizontal){
                Text(tr(reset)).fixedSize()
                Text(row.compactDeadline(now,language)).fixedSize(horizontal:false,vertical:true)
            }.font(.system(size:11.5)).monospacedDigit().foregroundStyle(ink.muted)
                .multilineTextAlignment(.trailing).frame(width:124,alignment:.trailing)
        }.frame(minHeight:21).contentShape(Rectangle()).help(description).accessibilityElement(children:.ignore).accessibilityLabel(description)
    }
}
private struct Panel: View {
    private func tr(_ text: String) -> String { data.language.text(text) }
    private var languagePicker: some View {
        Picker("语言 / Language",selection:Binding(get:{data.language},set:{data.setLanguage($0)})) {
            Text("简体中文").tag(AppLanguage.chinese)
            Text("English").tag(AppLanguage.english)
        }.labelsHidden().pickerStyle(.segmented).controlSize(.small).frame(width:148)
            .accessibilityLabel("语言 / Language")
    }
    @ObservedObject var data:Monitor
    @Environment(\.colorScheme) private var scheme
    let panelHeight:CGFloat
    private var ink:Ink { Ink(dark:scheme == .dark) }
    private var visibleHeight:CGFloat {
        switch data.scope {
        case .all: return min(panelHeight,manualStart ? 372 : 644)
        case .web: return min(panelHeight,data.web ? 644 : 260)
        case .rewards: return min(panelHeight,586)
        case .sources: return min(panelHeight,570)
        case .agent: return min(panelHeight,600)
        case .api:
            let more = data.active.filter{$0.grant}.reduce(0){ $0 + max(0,(data.reports[$1.id]?.rows?.count ?? 1)-1) }
            let base:CGFloat = data.web ? (data.active.filter{$0.grant}.count==2 ? 644 : 612) : 268
            return min(panelHeight,base+CGFloat(more)*84)
        }
    }
    private var line:some View { Rectangle().fill(ink.rule).frame(height:1) }
    private var googleBusy:Bool {data.busy("google")}
    private func accountsSection(_ group:String)->some View {
        let google=group=="google",items=data.accounts.filter{$0.group==group}
        let busy=data.busy(group)
        return VStack(alignment:.leading,spacing:6){
            HStack(spacing:6){
                Text(google ? "Gemini / Google" : "ChatGPT / OpenAI").font(.system(size:14,weight:.semibold)).foregroundStyle(ink.heading)
                Spacer()
                Button(tr("＋ 添加账号")){data.addAccount(group)}.controlSize(.small).disabled(busy || items.contains{data.sessionState[$0.id]=="正在打开…"}).help(tr("新建独立 Chrome 资料并打开官网，由你手动登录"))
            }
            if data.shared {
            HStack{
                Button {data.select(group,context:nil)}label:{Label(tr("现有 Chrome"),systemImage:data.current[group]==nil ? "checkmark.circle.fill" : "circle")}.buttonStyle(.plain).foregroundStyle(data.current[group]==nil ? ink.teal : ink.muted).disabled(busy)
                Spacer()
                if data.current[group]==nil {Button(tr(busy ? "核对中…" : "核对")){data.checkAccount(group)}.controlSize(.small).disabled(busy)}
            }
            if data.current[group]==nil {accountRow(group)}
            }
            ForEach(items){item in
                let chosen=data.current[group]==item.id
                HStack(spacing:6){
                    Button {data.loginAccount(item,showLogin:false)}label:{Label(item.alias ?? tr(item.label),systemImage:chosen ? "checkmark.circle.fill" : "circle").lineLimit(1).frame(maxWidth:110,alignment:.leading)}.buttonStyle(.plain).foregroundStyle(chosen ? ink.teal : ink.muted).disabled(busy)
                    Button {data.renameID=item.id;data.nickname=item.alias ?? "";data.pendingRemove=nil} label:{Image(systemName:"pencil")}.buttonStyle(.plain).help(tr("设置本机昵称"))
                    Text(tr(data.sessionState[item.id] ?? "未打开")).help(tr(data.sessionState[item.id] ?? "未打开")).lineLimit(1).truncationMode(.tail).font(.system(size:11)).foregroundStyle(ink.muted)
                    Spacer(minLength:0)
                    Button(tr(data.opened(item) ? "登录" : "打开")){data.loginAccount(item)}.controlSize(.small).disabled(busy)
                    if chosen && (data.online(item) || data.canResume(item)){Button(tr(busy ? "核对中…" : "核对")){data.checkAccount(group)}.controlSize(.small).disabled(busy)}
                    if data.opened(item){Button {data.closeAccount(item)} label:{Image(systemName:"xmark.circle")}.buttonStyle(.plain).help(tr("关闭此独立 Chrome，保留登录资料")).disabled(busy)}
                    else {Button {data.renameID=nil;data.pendingRemove=item.id} label:{Image(systemName:"trash")}.buttonStyle(.plain).help(tr("移除独立资料…")).disabled(busy)}
                }.font(.system(size:12))
                if data.renameID==item.id {
                    HStack{
                        TextField(tr("本机昵称，勿填账号或密码"),text:$data.nickname).onSubmit{data.rename(item)}
                        Button(tr("取消")){data.renameID=nil;data.nickname=""};Button(tr("保存")){data.rename(item)}
                    }.controlSize(.small)
                }
                if data.pendingRemove==item.id && !data.opened(item){
                    Text(tr("移除该独立账号，并将此窗口的所有本地浏览器资料移入废纸篓？不影响官网账号。"))
                        .font(.caption).foregroundStyle(ink.warning).fixedSize(horizontal:false,vertical:true)
                    HStack{Button(tr("取消")){data.pendingRemove=nil};Button(tr("确认移除"),role:.destructive){data.removeAccount(item)}}.controlSize(.small)
                }
            }
        }.font(.system(size:12)).padding(.vertical,8)
    }
    private func accountRow(_ group:String)->some View {
        let google=group=="google", r=data.groupReport(group)
        let contexts=r?.profileOptions ?? []
        let active=data.pinned[group] ?? r?.sessionScope
        let number=contexts.firstIndex(where:{$0==active}).map{String($0+1)}
        let label=google ? "Google" : "OpenAI"
        let info=data.reports["googleBenefits"]
        let count=info?.accountCount.map{"本连接可见 \($0) 个"} ?? "账号数未核实"
        let slots=Set((info?.accountSlots ?? [])+(r?.accountSlots ?? [])+[0]).sorted()
        let current=data.googleSlot ?? r?.slot ?? 0
        let profileText=number.map{"资料 "+$0+"/"+String(contexts.count)} ?? (contexts.isEmpty ? "当前窗口" : "选择资料")
        return HStack(spacing:6){
            Text(tr(label)).fontWeight(.medium).foregroundStyle(ink.heading)
            if let item=data.selectedAccount(group){
                Spacer();Text(item.alias ?? tr(item.label)).lineLimit(1).foregroundStyle(ink.teal)
                Button(tr("管理")){data.scope = .sources}.controlSize(.small)
            } else if !data.shared {
                Spacer();Button(tr("添加独立账号")){data.scope = .sources}.controlSize(.small)
            } else {
                if google { Text(tr(count)).foregroundStyle(ink.muted) }
            Spacer(minLength:1)
            Menu {
                Button(tr("自动匹配账单窗口")){data.select(group,context:nil)}
                ForEach(contexts.indices,id:\.self){i in
                    Button(tr((contexts[i]==active ? "✓  " : "")+"Chrome 资料 \(i+1)")){data.select(group,context:contexts[i])}
                }
                if google {
                    Divider()
                    ForEach(slots,id:\.self){ix in
                        Button(tr((ix==current ? "✓  " : "")+(ix==0 ? "默认账号" : "账号槽 \(ix)"))){
                            data.select(group,context:number==nil ? nil : active,slot:ix)
                        }
                    }
                    Button(tr("在 Google One 核对账号 ↗")){data.portal("one")}
                }
            } label:{Text(tr(profileText+(google ? (current==0 ? " · 默认" : " · 槽 \(current)") : "")))}
            .fixedSize().controlSize(.small).disabled(data.busy(group))
            .help(tr("只列已连接且有相关页面的 Chrome 资料；资料数不是账号总数。多账号请分别打开对应的账单或权益页，再重新核对。选择只在本次运行有效。"))
            }
        }.font(.system(size:11.5)).padding(.vertical,5)
    }
    private func benefitLine(_ name:String,_ detail:String,_ action:String,_ key:String,_ highlighted:Bool=false,_ path:String="")->some View {
        HStack(spacing:8){
            VStack(alignment:.leading,spacing:3){
                Text(tr(name)).font(.system(size:13.5,weight:.semibold)).foregroundStyle(ink.heading)
                Text(tr(detail)).font(.system(size:12)).foregroundStyle(highlighted ? ink.warning : ink.muted).fixedSize(horizontal:false,vertical:true)
            }
            Spacer(minLength:3)
            Button(tr(action)+" ↗"){data.portal(key,path:path)}.font(.system(size:11.5,weight:.medium)).controlSize(.small).fixedSize().help(tr("打开官方页面，不自动提交")).accessibilityLabel(tr(name)+" · "+tr(action))
        }.padding(.vertical,7)
    }
    private var googleView:some View {
        let r=data.reports["googleBenefits"],studio=data.reports["geminiAPI"]
        return VStack(spacing:0){
            if data.allowed.contains("googleBenefits") {
                HStack(spacing:6){
                    Text(tr(r?.sub ?? "Google 权益")).font(.system(size:13,weight:.semibold)).foregroundStyle(ink.heading)
                    Spacer(minLength:0)
                    Toggle(tr("提醒"),isOn:Binding(get:{data.googleAlerts},set:{data.setGoogleAlerts($0)})).toggleStyle(.switch).controlSize(.mini).font(.system(size:11)).help(tr("发现明确的领取入口时提醒，不自动兑换"))
                    Button(tr(googleBusy ? "检查中…" : "重新核对")){data.checkGoogle()}.controlSize(.small).disabled(googleBusy)
                }.padding(.vertical,8)
                accountRow("google")
                if let total=r?.listed, let matched=r?.detailsRead {
                    let actions=(r?.rows ?? []).filter{$0.offer==true && $0.target=="benefit"}.count
                    Text(tr("会员明细 \(matched)/\(total) · 已核实 \(actions) 个领取入口，需确认资格"))
                        .font(.system(size:11.5)).foregroundStyle(ink.teal).frame(maxWidth:.infinity,alignment:.leading).padding(.bottom,5)
                }
                if let note=r?.periodNote {
                    let posted=studio?.rows?.first?.startDate.map{" · 入账 "+$0} ?? ""
                    Text(tr(note+posted)).font(.system(size:11.5)).foregroundStyle(ink.muted).frame(maxWidth:.infinity,alignment:.leading).padding(.bottom,5)
                }
                line
                benefitLine("AI Studio · 共享抵扣",geminiAPIDetail(),studio?.offer==true ? "去领取" : "核对","studio",studio?.offer==true)
                line
                if r?.previousWindow==true {Text(tr("上次核对 · 请点「重新核对」更新当前窗口")).font(.caption).foregroundStyle(ink.warning).padding(5)}
                if let rows=r?.rows,!rows.isEmpty {
                    ForEach(rows.indices,id:\.self){ i in
                        let m=rows[i]
                        let detail=(m.value ?? "待核实")+(m.hasQuota==true ? " · "+m.resetLabel(data.now) : "")
                        benefitLine(m.label,detail,m.action ?? "查看",m.target ?? "perks",m.offer==true,m.path ?? "");line
                    }
                    if let note=r?.note,!note.isEmpty {Text(tr(note)).font(.caption).foregroundStyle(ink.warning).padding(6)}
                }else{
                    benefitLine("Google One",r?.error ?? (googleBusy ? "正在核对会员权益…" : "点「重新核对」读取会员权益"),"官网","perks");line
                    benefitLine("开发者计划","查看每月赠金、领取条件和结算账号","官网","dev")
                }
            }else{
                Text(tr("尚未授权 Google 权益")).padding(.top,20);Button(tr("选择来源")){data.privacy()}.padding(10)
            }
        }
    }
    private var rewardsView: some View {
        VStack(spacing:0){
            HStack{
                Text(tr("签到与活动")).font(.system(size:13,weight:.semibold))
                Spacer()
                Button(tr("管理签到来源")){data.privacy()}.controlSize(.small)
            }.foregroundStyle(ink.muted).padding(.vertical,9)
            Text(tr("只在你点击时打开对应客户端。没有签到回执时只在这里提示，不会定时重试。"))
                .font(.system(size:12)).foregroundStyle(ink.muted).frame(maxWidth:.infinity,alignment:.leading).fixedSize(horizontal:false,vertical:true).padding(.bottom,8)
            line
            ForEach(data.rewards.filter{data.allowed.contains($0.id)}){item in rewardRow(item);line}
            Text(tr("账单与重置券")).font(.system(size:12,weight:.semibold)).foregroundStyle(ink.muted).frame(maxWidth:.infinity,alignment:.leading).padding(.top,3).padding(.bottom,6)
            line
            monitorRow("OpenAI API",detail:openAIDetail(),warn:data.reports["openaiAPI"]?.rows?.allSatisfy{$0.unavailable==true} == true)
            line
            monitorRow("Gemini API",detail:geminiAPIDetail())
            line
            monitorRow("Codex 重置券",detail:codexCouponDetail())
            Text(tr("Google 月赠及其他权益请在「Google 权益」核对。"))
                .font(.system(size:11.5)).foregroundStyle(ink.muted).frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,8)
        }
    }
    private func rewardRow(_ item:RewardItem)->some View {
        let running=data.rewardRunning.contains(item.id)
        let unknown=item.daily && item.state=="unchecked"
        let status=unknown ? "今日签到未确认" : item.detail
        return HStack(spacing:8){
            VStack(alignment:.leading,spacing:4){
                Text(item.name).font(.system(size:13.5,weight:.semibold))
                Text(tr(running ? "正在检查…" : status)).font(.system(size:12))
                    .foregroundStyle(item.confirmed ? ink.teal : item.state=="claimable" ? ink.warning : ink.muted)
                    .fixedSize(horizontal:false,vertical:true)
                if let t=item.checkedAt {Text(tr("检查于 "+stamp(Date(timeIntervalSince1970:t),"MM/dd HH:mm"))).font(.system(size:11)).foregroundStyle(ink.muted)}
            }
            Spacer(minLength:2)
            if running {ProgressView().controlSize(.small)}
            else {
                Button(tr("检查")){data.checkReward(item.id,claim:false)}.accessibilityLabel(item.name+" · "+tr("检查"))
                if item.daily && ["unchecked","claimable"].contains(item.state) {
                    Button(tr("一键签到")){data.checkReward(item.id,claim:true)}.accessibilityLabel(item.name+" · "+tr("一键签到"))
                }else if !item.daily && item.state=="claimable" {
                    Button(data.language == .english ? "Claim" : "领取"){data.checkReward(item.id,claim:true)}
                }
            }
        }.controlSize(.small).disabled(!data.rewardRunning.isEmpty).padding(.vertical,10)
    }
    private func monitorRow(_ title:String,detail:String,warn:Bool=false)->some View {
        HStack(alignment:.top,spacing:8){
            Image(systemName:"eye").font(.system(size:12)).foregroundStyle(ink.muted).padding(.top,2)
            VStack(alignment:.leading,spacing:3){
                Text(tr(title)).font(.system(size:13,weight:.semibold))
                Text(tr(detail)).font(.system(size:12)).foregroundStyle(warn ? ink.warning : ink.muted).fixedSize(horizontal:false,vertical:true).lineLimit(3)
            }
            Spacer(minLength:2)
            Text(tr("仅监控")).font(.system(size:11)).foregroundStyle(ink.muted).fixedSize()
        }.padding(.vertical,7)
    }
    private func openAIDetail()->String {
        guard let r=data.reports["openaiAPI"], r.useful else {return "等待账单；只监控，不自动激活或绑定组织"}
        return [r.previousWindow==true ? "上次核对" : nil,r.net.map{"净余额 "+$0},r.rows?.first.map{$0.label+" · "+$0.display+" · "+$0.resetLabel(data.now)},r.note].compactMap{$0}.filter{!$0.isEmpty}.joined(separator:" · ")
    }
    private func geminiAPIDetail()->String {
        guard let r=data.reports["geminiAPI"] else {return "等待读取 AI Studio"}
        if r.previousWindow==true {return "上次核对 · "+stamp(r.date)+" · 请重新核对"}
        if r.eligible==nil && r.offer != true {return r.error ?? "金额和领取状态待核实"}
        let balance=r.eligible.map{"可抵扣 "+$0+" · 截止日期未提供"} ?? "可抵扣金额待核实"
        return balance+(r.offer==true ? " · 有月赠领取入口" : " · 未检测到领取按钮")
    }
    private func codexCouponDetail()->String {
        guard let r=data.reports["codex"],r.useful else {return "等待读取；不自动使用"}
        let passes=(r.rows ?? []).filter{$0.label.contains("重置券") && !$0.expired(data.now)}
        if !passes.isEmpty {return passes.map{$0.display+" · "+$0.resetLabel(data.now)}.joined(separator:"；")+"（不自动使用）"}
        return "当前未发现重置券"
    }
    private var manualStart:Bool {data.scope == .all && !data.auto && data.reports.isEmpty && data.running.isEmpty}
    private var showGuide:Bool {
        guard [.all,.agent,.web,.api].contains(data.scope) else{return false}
        return data.active.contains{source in data.reports[source.id]?.rows?.contains{$0.percent != nil && $0.unavailable != true} == true}
    }
    private var startPanel:some View {
        VStack(spacing:12){
            Image(systemName:"gauge.with.dots.needle.0percent").font(.system(size:34,weight:.light)).foregroundStyle(ink.teal).accessibilityHidden(true)
            Text(tr("尚未读取额度")).font(.system(size:18,weight:.semibold)).foregroundStyle(ink.heading)
            Text(tr("手动模式已开启。刷新只查询额度，不会领取权益。"))
                .font(.system(size:12)).foregroundStyle(ink.muted).multilineTextAlignment(.center).fixedSize(horizontal:false,vertical:true)
            HStack(spacing:16){
                Button{data.manual()}label:{Label(tr("刷新额度  ⌘R"),systemImage:"arrow.clockwise").padding(.horizontal,6)}.buttonStyle(.borderedProminent).tint(ink.selection).disabled(data.refreshDisabled)
                Button(tr("管理账号")){data.scope = .sources}.buttonStyle(.plain).foregroundStyle(ink.teal)
            }.padding(.top,4)
            line.padding(.top,12)
            LevelGuide(language:data.language,ink:ink)
        }.frame(maxWidth:.infinity).padding(.vertical,28)
    }
    private var topBar:some View {
        HStack(spacing:8){
            Horizon().frame(width:28,height:28)
            Text(tr("余光")).font(.system(size:19,weight:.semibold)).tracking(1).foregroundStyle(ink.heading).fixedSize()
            if data.language == .chinese { Text(tr("AI 额度")).font(.system(size:12,weight:.medium)).foregroundStyle(ink.muted).fixedSize() }
            Spacer(minLength:0)
            Picker(tr("刷新模式"),selection:Binding(get:{data.auto},set:{v in if v != data.auto {data.toggleAuto()}})){
                Text(tr("自动")).tag(true);Text(tr("手动")).tag(false)
            }.pickerStyle(.segmented).labelsHidden().controlSize(.small).frame(width:data.language == .english ? 116 : 100).tint(ink.selection).help(tr("手动模式不自动查询或领取，已发起的任务可继续完成"))
            Button{data.scope = .sources}label:{Image(systemName:"person.2").frame(width:26,height:26).contentShape(Rectangle())}.buttonStyle(.plain).help(tr("管理账号")).accessibilityLabel(tr("管理账号"))
            Button(action:{data.manual()}){
                ZStack {
                    if data.running.isEmpty {Image(systemName:"arrow.clockwise")}
                    else {ProgressView().controlSize(.small)}
                }.frame(width:26,height:26).contentShape(Rectangle())
            }.buttonStyle(.plain).disabled(data.refreshDisabled).keyboardShortcut("r").help(tr("刷新额度 ⌘R · 跳过需要验证的来源，多个 Chrome 资料时可能短暂切窗")).accessibilityLabel(tr(data.running.isEmpty ? "刷新额度" : "正在刷新"))
                    Menu {
                        Button(tr("隐私与来源…")){data.privacy()}.keyboardShortcut(",")
                Divider()
                Button(data.language == .chinese ? "✓  简体中文" : "简体中文") { data.setLanguage(.chinese) }
                Button(data.language == .english ? "✓  English" : "English") { data.setLanguage(.english) }
                Divider()
                        Button(tr(data.login ? "✓  登录时启动" : "登录时启动")){data.toggleLogin()}
                        Divider()
                        Button(tr("退出余光")){NSApp.terminate(nil)}.keyboardShortcut("q")
                    } label: {Image(systemName:"gearshape").frame(width:22,height:26)}.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help(tr("设置与退出")).accessibilityLabel(tr("设置与退出"))
        }
    }
    private func permission(_ id:String,_ label:String,_ hint:String="")->some View {
        Toggle(isOn:Binding(get:{data.draft.contains(id)},set:{on in
            if on { data.draft.insert(id) } else {
                data.draft.remove(id)
                if id=="sharedChrome" {data.draft.subtract(Source.sharedOnly)}
            }
        })) {
            VStack(alignment:.leading,spacing:3){
                Text(tr(label)).font(.system(size:14,weight:.medium))
                if !hint.isEmpty {Text(tr(hint)).font(.system(size:12)).foregroundStyle(ink.muted).fixedSize(horizontal:false,vertical:true)}
            }.frame(maxWidth:.infinity,alignment:.leading)
        }.toggleStyle(.switch).controlSize(.small).padding(.vertical,7).accessibilityLabel(tr(label)+(hint.isEmpty ? "" : (data.language == .english ? ", " : "，")+tr(hint)))
    }
    private func permissionSection(_ title:String,_ note:String)->some View {
        VStack(alignment:.leading,spacing:5){
            Text(tr(title)).font(.system(size:15,weight:.semibold)).foregroundStyle(ink.heading)
            Text(tr(note)).font(.system(size:12.5)).foregroundStyle(ink.muted).fixedSize(horizontal:false,vertical:true)
        }.frame(maxWidth:.infinity,alignment:.leading).padding(.top,16).padding(.bottom,6)
    }
    private var privacyPanel:some View {
        let count=data.draft.subtracting(["sharedChrome","backgroundProfiles"]).count
        return VStack(spacing:0){
            HStack(spacing:10){
                Horizon().frame(width:34,height:34)
                VStack(alignment:.leading,spacing:2){
                    Text(tr("余光")).font(.system(size:20,weight:.semibold)).foregroundStyle(ink.heading)
                    Text(tr("隐私与来源")).font(.system(size:12)).foregroundStyle(ink.muted)
                }
                Spacer()
            languagePicker
                if data.allowed.isEmpty {Button(tr("退出")){NSApp.terminate(nil)}.keyboardShortcut("q")}
                else {Button(tr("取消")){data.cancelPrivacy()}.keyboardShortcut(.cancelAction)}
            }.buttonStyle(.plain).padding(.horizontal,20).padding(.vertical,14).background(ink.chrome)
            line
            ScrollView {
                VStack(alignment:.leading,spacing:0){
                    Text(tr("允许余光查看哪些额度？")).font(.system(size:19,weight:.semibold)).padding(.bottom,8)
                    Text(tr("请求只发往所选服务商。需要登录或验证时，暂停该来源，其他额度继续同步。"))
                        .font(.system(size:13)).foregroundStyle(ink.muted).lineSpacing(3).fixedSize(horizontal:false,vertical:true)
                    Toggle(tr("自动同步所选额度"),isOn:$data.draftAuto).toggleStyle(.switch).controlSize(.small).padding(.top,10)
                    permissionSection("独立网页登录","在专用 Chrome 窗口自行登录。登录状态保存在本机，默认不连接日常浏览器。")
                    permission("chatgpt","ChatGPT","网页方案与限额")
                    permission("openaiAPI","OpenAI API","平台账单、赠金和订阅关联状态")
                    permission("gemini","Gemini","网页用量与重置时间")
                    permission("geminiAPI","Gemini API","Cloud 赠金和 AI Studio 可抵扣额")
                    permission("googleBenefits","Google 权益","Google One、开发者计划、AI Studio 与账号数量")
                    permission("backgroundProfiles","后台复用独立登录","自动模式下可用无窗口 Chrome 读取已选独立账号。主动关闭后，本次运行不再重启该账号。")
                    line
                    permissionSection("本机工具与余额","使用你已登录的命令行工具或下列凭据，查询用量或登录状态。余光不会另存密钥。")
                    permission("codex","Codex CLI");permission("agy","Antigravity CLI")
                    permission("claude","Claude Code","仅检查登录状态");permission("grok","Grok CLI")
                    permission("kimi","Kimi Code","读取本机 Kimi Code 凭据，向 Kimi 查询")
                    permission("deepseek","DeepSeek","从 ~/.hermes/.env 读取对应密钥，向 DeepSeek 查询")
                    line
                    permissionSection("签到与活动","只在你点击检查、签到或领取时启动对应客户端，使用临时本机调试连接。不自动打开或代领。")
                    ForEach(rewardDefaults){item in permission(item.id,item.name)}
                    line
                    permissionSection("现有 Chrome · 高级选项","只连接本机已开启的 9222 调试端口。该连接可访问浏览器资料，请只使用可信的专用浏览器，不要转发端口。")
                    permission("sharedChrome","允许使用现有 Chrome","也可用于上方已授权但未选择独立账号的网页服务")
                    if data.draft.contains("sharedChrome") {
                        ForEach(Source.list.filter{Source.sharedOnly.contains($0.id)}){s in permission(s.id,s.name+" 网页")}
                    }
                    line
                    permissionSection("本机数据","撤销授权不删除登录资料。清除会重置设置、昵称和提醒，并将余光登记的独立浏览器资料移入废纸篓。不删除日常 Chrome、CLI 凭据或官网账号。")
                    if data.hasWindows {
                        Button(tr("关闭余光的独立窗口")){for item in data.accounts where data.opened(item){data.closeAccount(item)}}.disabled(!data.canEdit)
                    } else if data.confirmReset {
                        Text(tr("确认清除所有本地账号与授权？如需永久删除，请自行清空废纸篓。" )).foregroundStyle(ink.warning).fixedSize(horizontal:false,vertical:true).padding(.vertical,8)
                        HStack{Button(tr("保留数据")){data.confirmReset=false};Button(tr("确认清除"),role:.destructive){data.clearPrivateData()}.disabled(!data.canEdit)}
                    } else {Button(tr("清除本地账号与设置…"),role:.destructive){data.confirmReset=true}.disabled(!data.canEdit)}
                }.padding(.horizontal,20).padding(.vertical,18)
            }
            line
            HStack{
                Text(tr(!data.canEdit ? "等待正在运行的检查结束" : data.notice.isEmpty ? (count==0 ? "尚未选择来源" : "已选 \(count) 项 · "+(data.draftAuto ? "自动同步" : "手动刷新")) : data.notice))
                    .font(.system(size:12)).foregroundStyle(ink.muted).fixedSize(horizontal:false,vertical:true)
                Spacer()
                Button(tr(count==0 && !data.allowed.isEmpty ? "撤销全部授权" : "允许所选来源")){data.applyPrivacy()}
                    .buttonStyle(.borderedProminent).disabled(!data.canEdit || (count==0 && data.allowed.isEmpty) || data.confirmReset)
            }.padding(.horizontal,20).padding(.vertical,12).background(ink.chrome)
        }.frame(width:448,height:panelHeight).foregroundStyle(ink.primary).background(ink.surface).tint(ink.teal)
    }
    var body:some View {
        Group {
            if data.editingPrivacy {privacyPanel} else {dashboard}
        }.environment(\.locale, Locale(identifier: data.language.rawValue))
    }
    private var dashboard:some View {
        VStack(spacing:0){
            VStack(spacing:10){
                topBar
                Picker(tr("类别"),selection:$data.scope){ForEach(Scope.allCases){s in Text(tr(s.rawValue)).tag(s)}}.labelsHidden().pickerStyle(.segmented).tint(ink.selection).controlSize(data.language == .english ? .small : .regular).onChange(of:data.scope){_,_ in data.expanded=false;if data.scope == .rewards && data.googlePanel {data.showGoogle()}}
            }.padding(.top,12).padding(.horizontal,18).padding(.bottom,12).background(ink.chrome)
            line
            if showGuide {LevelGuide(language:data.language,ink:ink).padding(.horizontal,18).padding(.vertical,8);line}
            ScrollViewReader { reader in
                ScrollView(.vertical){
                    VStack(spacing:0){
                        Color.clear.frame(height:1).id("top")
                        if data.scope == .all && !data.pendingCheckIns.isEmpty {
                            Button {data.googlePanel=false;data.scope = .rewards} label:{
                                HStack(spacing:6){
                                    Image(systemName:"calendar.badge.clock")
                                    VStack(alignment:.leading,spacing:3){
                                        ForEach(data.pendingCheckIns){item in
                                            Text(item.name+" · "+tr(item.state=="claimable" ? "今日未签到" : "今日签到未确认"))
                                                .foregroundStyle(item.state=="claimable" ? ink.warning : ink.muted)
                                        }
                                    }
                                    Spacer();Text(tr("查看"));Image(systemName:"chevron.right")
                                }.font(.system(size:12)).contentShape(Rectangle()).padding(.vertical,8)
                            }.buttonStyle(.plain).foregroundStyle(ink.teal)
                            line
                        }
                        if data.scope == .all && data.enabled.allSatisfy({$0.id=="googleBenefits"}) {
                            VStack(spacing:12){
                                Text(tr("已选择权益或签到来源")).font(.headline)
                                Text(tr("额度与活动分开检查，请到「领取」核对。"))
                                    .font(.callout).foregroundStyle(ink.muted)
                                Button(tr("查看权益与活动")){data.scope = .rewards}.buttonStyle(.borderedProminent)
                                Button(tr("添加额度来源")){data.privacy()}.buttonStyle(.plain).foregroundStyle(ink.teal)
                            }.padding(.vertical,28)
                        } else if manualStart {startPanel}
                        else if data.scope == .rewards {
                            Picker(tr("领取方式"),selection:$data.googlePanel){Text(tr("Google 权益")).tag(true);Text(tr("签到与活动")).tag(false)}
                                .labelsHidden().pickerStyle(.segmented).controlSize(.small).padding(.top,10)
                                .onChange(of:data.googlePanel){_,google in if google {data.showGoogle()}}
                            if data.googlePanel {googleView} else {rewardsView}
                        } else if data.scope == .sources {
                            HStack {
                                Button {data.privacy()} label:{Label(tr("隐私与来源"),systemImage:"lock.shield")}.buttonStyle(.plain).foregroundStyle(ink.teal)
                                Spacer()
                                Text(tr("读到额度 \(data.active.count) 项")).font(.system(size:12)).monospacedDigit()
                            }.padding(.vertical,11).foregroundStyle(ink.muted)
                            line
                            if data.hasGroup("google") || data.hasGroup("openai") {
                                if data.hasGroup("google"){accountsSection("google");line};if data.hasGroup("openai"){accountsSection("openai");line}
                                Text(tr("每组只同步选中账号。自动模式会复用已打开的登录；手动模式请点核对。"))
                                    .font(.caption).foregroundStyle(ink.muted).fixedSize(horizontal:false,vertical:true).padding(.vertical,8);line
                            }
                            ForEach(data.catalog){s in connection(s);line}
                            Text(tr("安装客户端不代表已登录。需要验证时，完成后单独刷新对应来源。不同入口不合计。"))
                                .font(.system(size:12)).foregroundStyle(ink.muted).padding(.vertical,12)
                        } else {
                        if data.scope == .api {
                            if data.selected.contains(where:{$0.grant}) {
                                HStack{
                                    Text(tr("API 赠金与抵扣")).font(.system(size:12,weight:.semibold))
                                    Spacer();Text(tr("剩余 / 获赠")).font(.system(size:11.5))
                                }.foregroundStyle(ink.muted).padding(.top,11)
                                ForEach(data.selected.filter{$0.grant}){s in
                                    accountRow(s.id=="geminiAPI" ? "google" : "openai")
                                    if let r=data.reports[s.id],r.useful {section(s,r)} else {connection(s)}
                                    if s.id=="geminiAPI" {
                                        HStack(spacing:5){
                                            Text(tr(data.reports[s.id]?.eligible.map{"AI Studio 可抵扣 "+$0+" · 不叠加 · 截止日期未提供"} ?? "AI Studio 抵扣额未核实")).font(.system(size:11.5)).foregroundStyle(ink.muted)
                                            Spacer(minLength:2)
                                            Button(tr("查权益")){data.googlePanel=true;data.scope = .rewards}.controlSize(.small)
                                        }.padding(.bottom,8)
                                    } else if s.id=="openaiAPI" {
                                        if let r=data.reports[s.id],!r.useful {netBalance(r).padding(.bottom,6)}
                                        HStack{Text(tr(data.reports[s.id]?.allowance.map{"订阅已关联 · 每月 "+$0} ?? "订阅月赠待核对")).font(.system(size:11.5)).foregroundStyle(ink.muted);Spacer();Button(tr("查订阅 ↗")){data.portal("openaiPlan")}.controlSize(.small)}.padding(.bottom,8)
                                    }
                                    line
                                }
                            } else {
                                HStack{Text(tr("读取订阅赠金需要 Chrome")).font(.system(size:12));Spacer();Button(tr("选择来源")){data.privacy()}.controlSize(.small)}.padding(.vertical,12);line
                            }
                            if data.allowed.contains("deepseek"){Text(tr("账户余额")).font(.system(size:12,weight:.semibold)).foregroundStyle(ink.muted).frame(maxWidth:.infinity,alignment:.leading).padding(.top,12)}
                            ForEach(data.selected.filter{!$0.grant}){s in
                                if let r=data.reports[s.id],r.useful {section(s,r)} else {connection(s)}
                                line
                            }
                            if data.allowed.contains("geminiAPI") {Text(tr("Google 赠金由多项云服务共用。订阅面额不是可用余额。"))
                                .font(.system(size:11.5)).foregroundStyle(ink.muted).fixedSize(horizontal:false,vertical:true).frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,11)}
                        } else {
                        if data.scope == .web && data.web {if data.hasGroup("google"){accountRow("google")};if data.hasGroup("openai"){accountRow("openai")};line}
                        ForEach(data.active){s in
                            if let r=data.reports[s.id]{section(s,r);line}
                        }
                        if data.selected.isEmpty {
                            VStack(spacing:12){Text(tr("此分类暂无授权来源")).font(.headline);Button(tr("选择来源")){data.privacy()}}.padding(.top,40)
                        } else if !data.pending.isEmpty {
                            let show=data.expanded || data.scope != .all || data.active.isEmpty
                            if data.scope == .all && !data.active.isEmpty {
                                Button {data.expanded.toggle();if data.expanded {DispatchQueue.main.async{reader.scrollTo("pending",anchor:.top)}}} label:{
                                    HStack(spacing:8){Image(systemName:show ? "chevron.down" : "chevron.right").font(.system(size:11,weight:.semibold));Text(tr("其他来源 (\(data.pending.count))")).font(.system(size:13,weight:.medium));Spacer();Text(tr(show ? "收起" : "查看连接状态")).font(.system(size:12))}.contentShape(Rectangle()).frame(height:40)
                                }.buttonStyle(.plain).foregroundStyle(ink.muted).id("pending")
                            }
                            if show { ForEach(data.pending){s in problem(s);line} }
                        }
                        if data.scope == .web && data.web {Text(tr("仅显示网页提供的用量或限额提示。没有提示不代表仍有生成次数。")).font(.system(size:12)).foregroundStyle(ink.muted).frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,12)}
                        }
                        }
                    }.padding(.horizontal,18)
                }.onChange(of:data.scope){_,_ in reader.scrollTo("top",anchor:.top)}
            }
            line
            HStack(spacing:6){
                if !data.notice.isEmpty {Text(tr(data.notice)).lineLimit(1).minimumScaleFactor(0.8);Spacer()}
                else if data.scope == .rewards && data.googlePanel {
                    Text(tr(googleBusy ? "正在核对权益…" : (data.reports["googleBenefits"].map{verifiedAt($0)} ?? "未读取")));Spacer()
                    Text(tr(data.web && data.auto ? "权益 / 账单 15 分钟" : "未自动检查"))
                } else if data.scope == .rewards {
                    Text(tr(!data.rewardRunning.isEmpty ? "正在检查活动…" : (data.latestReward.map {"活动检查于 "+stamp($0,"HH:mm:ss")} ?? "暂无数据"))).monospacedDigit();Spacer()
                    Text(tr("仅手动操作"))
                } else {
                    Text(tr(data.running.isEmpty ? (data.latest.map {"检查于 "+stamp($0,"HH:mm:ss")} ?? (data.auto ? "暂无数据" : "等待刷新")) : "正在刷新…")).monospacedDigit();Spacer()
                    Text(tr(!data.auto ? "手动刷新" : data.web ? "每 5 分钟 · 网页 15 分钟" : "每 5 分钟")).help(tr("打开菜单时按需更新；登录或验证后单独刷新该来源"))
                }
            }.font(.system(size:11.5)).foregroundStyle(ink.muted).padding(.horizontal,18).frame(height:34).background(ink.chrome)
        }.frame(width:448,height:visibleHeight).foregroundStyle(ink.primary).background(ink.surface).tint(ink.teal)
    }
    private func section(_ s:Source,_ r:Report)->some View {
        let old=r.old(data.now,s)
        return VStack(alignment:.leading,spacing:5){
            HStack(spacing:6){
                Text(s.name).font(.system(size:15,weight:.semibold)).foregroundStyle(ink.heading).fixedSize()
                if data.scope == .all {
                    Text(tr(s.scope.rawValue)).font(.system(size:11,weight:.medium)).foregroundStyle(ink.muted).padding(.horizontal,5).padding(.vertical,2).background(ink.chrome,in:RoundedRectangle(cornerRadius:4)).fixedSize()
                }
                Spacer(minLength:2)
                if old { Text(tr(r.previousWindow==true ? "上次核对" : s.grant && r.stale==true ? "账单快照" : "旧数据")).font(.system(size:11.5)).foregroundStyle(ink.warning) }
                else if let sub=r.sub,!sub.isEmpty {Text(tr(sub)).font(.system(size:11.5)).foregroundStyle(ink.muted).lineLimit(1).truncationMode(.middle).help(tr(sub))}
                if old || r.sub?.isEmpty==false {Rectangle().fill(ink.rule).frame(width:1,height:10).accessibilityHidden(true)}
                Text(stamp(r.date)).monospacedDigit().font(.system(size:11)).foregroundStyle(ink.muted).fixedSize()
                if s.grant && data.scope == .api {
                    Button {data.refresh(force:true,one:s.id,align:true)} label:{Image(systemName:"arrow.clockwise").font(.system(size:12)).frame(width:20,height:20).contentShape(Rectangle())}.buttonStyle(.plain).disabled(data.running.contains(s.id)).foregroundStyle(ink.teal).help(tr("刷新月赠金"))
                }
                if s.url != nil { Button{data.open(s)}label:{Image(systemName:"arrow.up.right").font(.system(size:11,weight:.medium)).frame(width:18,height:20).contentShape(Rectangle())}.buttonStyle(.plain).foregroundStyle(ink.teal).help(data.language == .english ? "Open \(s.name) website" : "打开 \(s.name) 网页").accessibilityLabel(data.language == .english ? "Open \(s.name) website" : "打开 \(s.name) 网页") }
            }.frame(minHeight:20).help(tr(s.origin)+" · "+tr("读取于 "+stamp(r.date,"MM/dd HH:mm:ss")))
            if s.id=="openaiAPI" {netBalance(r)}
            if r.previousWindow==true {Text(tr("切换了 Chrome 窗口，点刷新重新核对")).font(.system(size:11.5)).foregroundStyle(ink.warning)}
            if let rows=r.rows {
                if s.grant {
                    ForEach(rows.indices,id:\.self){i in
                        if rows[i].unavailable==true {
                            VStack(alignment:.trailing,spacing:3){
                                HStack {Text(tr(rows[i].label));Text(tr("已停用")).font(.system(size:11));Spacer();Text(tr(rows[i].display)).monospacedDigit()}.font(.system(size:12.5))
                                Text(tr(rows[i].resetLabel(data.now))).font(.system(size:11.5))
                            }.foregroundStyle(ink.muted)
                        } else {grantLine(rows[i],old:old)}
                    }
                } else if s.id=="deepseek" {
                    ForEach(rows.indices,id:\.self){i in
                        HStack(alignment:.firstTextBaseline,spacing:6){
                            Text(tr(rows[i].label)).foregroundStyle(ink.muted).font(.system(size:12))
                            Text(tr(rows[i].display)).font(.system(size:16,weight:.semibold)).monospacedDigit().foregroundStyle(old ? ink.muted : rows[i].negative==true ? ink.tone(.critical) : ink.primary)
                            Spacer()
                            Text(tr(rows[i].resetLabel(data.now))).font(.system(size:11.5)).foregroundStyle(ink.muted)
                        }
                    }
                } else {ForEach(rows.indices,id:\.self){i in QuotaLine(language:data.language,row:rows[i],now:data.now,old:old,ink:ink)}}
            }
            if let parts=r.parts, !parts.isEmpty {usageParts(parts)}
            if s.id=="chatgpt", data.scope == .all, data.reports["codex"]?.useful == true {
                Text(tr("仅同账号与 Codex 共享；不同账号请分开看。"))
                    .font(.system(size:11.5)).foregroundStyle(ink.muted)
            }
            if s.id=="grok", data.scope == .all, r.rows?.first?.label=="每周共享额度", data.reports["grokWeb"]?.useful == true {
                Text(tr("同一账号的网页和 CLI 共用周额度，不相加。"))
                    .font(.system(size:11.5)).foregroundStyle(ink.muted)
            }
            if let note=r.note,!note.isEmpty {Text(tr(note)).font(.system(size:12)).foregroundStyle(ink.warning)}
        }.padding(.vertical,11)
    }
    private func netBalance(_ r:Report)->some View {
        HStack(spacing:8){
            Text(tr("API 净余额")).font(.system(size:12.5,weight:.medium))
            if r.net != nil {Text(tr(r.useful ? "到期日见各笔赠金" : "截止日期未提供")).font(.system(size:11.5)).foregroundStyle(ink.muted)}
            Spacer()
            Text(tr(r.net ?? "待核实")).monospacedDigit().font(.system(size:r.net==nil ? 12.5 : 17,weight:.semibold))
                .foregroundStyle(r.previousWindow==true || r.stale==true || r.net==nil || data.now.timeIntervalSince(r.date)>975 ? ink.muted : r.net?.hasPrefix("-")==true ? ink.tone(.critical) : ink.primary)
            Button{data.portal("overview")}label:{Image(systemName:"arrow.up.right").frame(width:18,height:18)}.buttonStyle(.plain).foregroundStyle(ink.teal).help(tr("查看 Billing Overview · 不含礼品卡钱包"))
        }
    }
    private func grantLine(_ row:Metric,old:Bool)->some View {
        let expired=row.expired(data.now), n=row.percent
        let blocked = expired || row.unavailable == true
        let level=Level.classify(n,inactive:old || blocked)
        let color=ink.tone(level)
        return VStack(alignment:.leading,spacing:6){
            HStack(alignment:.firstTextBaseline){
                Text(tr(row.label)).font(.system(size:12.5))
                if let n,!blocked {
                    let state=old ? "旧数据" : (n==0 ? "已用完" : level?.label ?? "待核实")
                    HStack(spacing:3){
                        if level == .critical {Image(systemName:n==0 ? "minus.circle.fill" : "exclamationmark.triangle.fill").font(.system(size:10))}
                        Text(Level.percentText(n)).monospacedDigit().font(.system(size:12,weight:.semibold))
                    }.foregroundStyle(color).fixedSize().help(tr(state)).accessibilityElement(children:.ignore).accessibilityLabel(tr(state)+(data.language == .english ? ", left " : "，剩余")+Level.percentText(n))
                }
                Spacer(minLength:2)
                if expired { Text(tr("待核对")).foregroundStyle(ink.muted) }
                else {
                    HStack(alignment:.firstTextBaseline,spacing:5){
                        Text(row.amountLeft ?? "—").font(.system(size:17,weight:.semibold)).foregroundStyle(color)
                        Text("/ "+(row.amountTotal ?? "—")).font(.system(size:13)).foregroundStyle(ink.muted)
                    }.monospacedDigit().lineLimit(1)
                }
            }
            if n != nil && !blocked {LevelBar(percent:n,level:level,ink:ink)}
            HStack{
                if data.scope == .api && !expired {
                    if row.unavailable == true, let status=row.grantStatus {Text(tr(status))}
                    else if let spent=row.spent {Text(tr((row.label.contains("共享") ? "已抵扣 " : "已用 ")+spent))}
                }
                Spacer()
                Text(tr(row.resetLabel(data.now)))
            }.font(.system(size:11.5)).monospacedDigit().foregroundStyle(ink.muted)
        }.help(tr(row.startDate.map{"发放日期："+$0} ?? "按账单中已发放的赠金显示"))
    }
    private func usageParts(_ parts:[Metric])->some View {
        VStack(alignment:.leading,spacing:5){
            Text(tr("已用明细 · 占本周总额度")).font(.system(size:11.5,weight:.medium)).foregroundStyle(ink.muted)
            LazyVGrid(columns:[GridItem(.flexible(),spacing:26),GridItem(.flexible())],spacing:4){
                ForEach(parts.indices,id:\.self){i in
                    HStack(spacing:4){
                        Text(tr(parts[i].label)).foregroundStyle(ink.muted)
                        Spacer(minLength:2)
                        Text(tr(parts[i].display)).monospacedDigit().fontWeight(.semibold)
                    }.font(.system(size:12)).accessibilityElement(children:.combine)
                }
            }
        }.padding(.top,3)
    }
    private func connection(_ s:Source)->some View {
        let item=data.reports[s.id], loading=data.running.contains(s.id)
        let detected=item?.detected ?? ""
        let isApp = !detected.isEmpty && detected != "CLI"
        let ready=item?.useful == true
        let old=item?.old(data.now,s) == true
        let shared = item?.rows?.first?.label=="每周共享额度"
        let allInactive = s.grant && item?.rows?.allSatisfy{$0.unavailable == true} == true
        let someInactive = s.grant && item?.rows?.contains(where:{$0.unavailable == true}) == true
        let success = s.grant ? (allInactive ? "所列赠金均已停用" : item?.rows?.first?.display ?? "已读取赠金") : shared ? "本周剩余 "+(item?.rows?.first?.display ?? "—") : "已读取额度"
        let state=ready ? (item?.previousWindow==true ? "上次核对 · 请刷新" : s.grant && item?.stale==true ? "已打开页快照 · "+success : old || item?.rows?.first?.expired(data.now)==true ? "数据已过期" : success) : item?.error ?? "等待检查"
        let symbol = ready && !old ? (someInactive ? "exclamationmark.circle" : "checkmark.circle.fill") : (item?.absent == true ? "circle.dashed" : "exclamationmark.circle")
        let problemText = item?.authRequired==true && state != "同步已暂停，验证后单独刷新" ? state+" · 已暂停同步" : state
        let detail = s.grant && !ready ? "待核对 · "+problemText : problemText
        return HStack(spacing:8){
            Image(systemName:symbol).foregroundStyle(ready && !old && !someInactive ? ink.teal : ink.muted).font(.system(size:15)).accessibilityHidden(true)
            VStack(alignment:.leading,spacing:4){
                HStack(spacing:6){
                    Text(s.name).font(.system(size:13.5,weight:.semibold)).fixedSize()
                    Text(tr(s.scope.rawValue)).font(.system(size:11.5)).foregroundStyle(ink.muted)
                    if s.id=="openaiAPI" {Text(tr("Platform 赠金")).font(.system(size:11.5)).foregroundStyle(ink.muted)}
                    if isApp { Text(tr("已发现应用")).font(.system(size:11.5)).foregroundStyle(ink.teal).help(detected) }
                }
                Text(tr(loading ? "正在检查…" : detail)).font(.system(size:12)).foregroundStyle(ink.muted).lineLimit(2).fixedSize(horizontal:false,vertical:true)
            }.help([tr(s.origin),detected].filter{!$0.isEmpty}.joined(separator:" · "))
            Spacer(minLength:2)
            if s.url != nil || (s.command != nil && !ready) {
                let action=s.url != nil ? (s.browser && item?.authRequired==true ? "去登录" : "打开网页") : "复制登录命令"
                Button(tr(action)){data.open(s)}.controlSize(.small).help(s.command ?? s.url ?? "").accessibilityLabel(tr(s.name)+" · "+tr(action))
            }
            if loading {ProgressView().controlSize(.small).frame(width:23)}
            else {Button{data.refresh(force:true,one:s.id,align:true)}label:{Image(systemName:"arrow.clockwise").font(.system(size:13)).frame(width:23,height:27).contentShape(Rectangle())}.buttonStyle(.plain).foregroundStyle(ink.teal).help(tr("单独刷新 "+s.name)).accessibilityLabel(tr("刷新")+" "+s.name+" "+tr(s.scope.rawValue))}
        }.padding(.vertical,9)
    }
    private func problem(_ s:Source)->some View {
        let loading=data.running.contains(s.id), msg=data.reports[s.id]?.error ?? "等待刷新"
        return HStack(spacing:8){
            VStack(alignment:.leading,spacing:3){
                HStack(spacing:6){Text(s.name).font(.system(size:13.5,weight:.medium));Text(tr(s.scope.rawValue)).font(.system(size:11.5)).foregroundStyle(ink.muted)}
                Text(tr(loading ? "检查中…" : msg)).font(.system(size:12)).foregroundStyle(ink.muted)
                if !loading && data.reports[s.id]?.authRequired==true && msg != "同步已暂停，验证后单独刷新" {
                    Text(tr("已暂停同步")).font(.system(size:11)).foregroundStyle(ink.warning)
                }
            }.help(tr(s.origin))
            Spacer()
            if !loading && (s.url != nil || s.command != nil){
                Button(tr(s.url != nil ? "打开网页" : "复制登录命令")){data.open(s)}.controlSize(.small).help(s.command ?? s.url ?? "")
            }
            if !loading && data.reports[s.id]?.authRequired==true {
                Button(tr("核对")){data.refresh(force:true,one:s.id,align:true)}.controlSize(.small).accessibilityLabel(tr("单独刷新 "+s.name))
            }
        }.padding(.vertical,9)
    }
}
@MainActor private final class Accessory:NSObject,NSApplicationDelegate,NSPopoverDelegate {
    private var item:NSStatusItem!
    private let popover=NSPopover(), monitor=Monitor()
    private var qaFolder:URL?
    func applicationDidFinishLaunching(_ notification:Notification){
        signal(SIGPIPE,SIG_IGN)
        NSApp.setActivationPolicy(.accessory)
        item=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength);item.autosaveName="AIQuotaMenuStatus"
        guard let b=item.button else {NSApp.terminate(nil);return}
        b.image=NSImage(systemSymbolName:"gauge.with.dots.needle.50percent",accessibilityDescription:nil)
        b.image?.isTemplate=true;b.imagePosition = .imageLeading;b.title=" AI";b.font = .systemFont(ofSize:12,weight:.semibold)
        monitor.languageChanged = { [weak b] language in
            b?.toolTip = language.text("余光 · 查看 AI 剩余额度")
            b?.setAccessibilityLabel(language.text("余光 · AI 额度"))
            b?.image?.accessibilityDescription = language.text("额度")
        }
        monitor.languageChanged?(monitor.language)
        b.target=self;b.action = #selector(toggle)
        let h=min(644,max(360,(NSScreen.main?.visibleFrame.height ?? 720)-52))
        popover.behavior = .transient;popover.animates=false;popover.delegate=self
        let controller=NSHostingController(rootView:Panel(data:monitor,panelHeight:h))
        controller.sizingOptions=[.preferredContentSize, .intrinsicContentSize]
        popover.contentViewController=controller;popover.contentSize=NSSize(width:448,height:min(monitor.auto || monitor.editingPrivacy ? 644 : 372,h))
        NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(wake),name:NSWorkspace.didWakeNotification,object:nil)
        monitor.begin()
        if monitor.editingPrivacy && !CommandLine.arguments.contains(where:{$0.hasPrefix("--verify-")}) {
            DispatchQueue.main.asyncAfter(deadline:.now()+0.7){if !self.popover.isShown && self.monitor.editingPrivacy {self.toggle()}}
        }
        if CommandLine.arguments.contains("--verify-menu") || monitor.audit || CommandLine.arguments.contains("--verify-layout") {
            let folder=CommandLine.arguments.contains("--verify-layout") ? "AIQuotaMenu/build/layout" : "AIQuotaMenu/build/verification"
            qaFolder=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(folder)
            if let dest=qaFolder {try? FileManager.default.createDirectory(at:dest,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])}
            // In manual mode no network jobs delay QA until the status button is mounted.
            DispatchQueue.main.asyncAfter(deadline:.now()+0.8){self.verify(0)}
        }
    }
    @objc private func wake(){monitor.tick()}
    func applicationWillTerminate(_ notification:Notification){monitor.stop()}
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{if !popover.isShown{toggle()};return false}
    @objc private func toggle(){
        if popover.isShown {popover.performClose(nil);return}
        guard let b=item.button else{return};monitor.now=Date();monitor.updateCheckInDay(monitor.now)
        if monitor.auto{if monitor.scope == .rewards && monitor.googlePanel {monitor.showGoogle()};monitor.refresh(opening:true)}
        popover.show(relativeTo:b.bounds,of:b,preferredEdge:.minY);popover.contentViewController?.view.window?.makeKey()
    }
    private func verify(_ n:Int){
        if !monitor.running.isEmpty && n<136 {DispatchQueue.main.asyncAfter(deadline:.now()+0.5){self.verify(n+1)};return}
        // Keep the real popover open through QA tab changes if another window takes focus.
        popover.behavior = .applicationDefined
        if !popover.isShown {toggle()}
        if !popover.isShown && n<144 {
            DispatchQueue.main.asyncAfter(deadline:.now()+0.4){self.verify(n+1)};return
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+0.75){
            self.save("overview");self.monitor.scope = .sources
            DispatchQueue.main.asyncAfter(deadline:.now()+0.6){
                self.save("sources");self.monitor.scope = .web
            DispatchQueue.main.asyncAfter(deadline:.now()+0.5){
                self.save("web");self.popover.contentViewController?.view.appearance=NSAppearance(named:.darkAqua);self.monitor.scope = .agent
                DispatchQueue.main.asyncAfter(deadline:.now()+0.5){
                    self.save("agent-dark");self.popover.contentViewController?.view.appearance=NSAppearance(named:.aqua);self.monitor.scope = .api
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.55){
                        self.save("api-light")
                        self.monitor.googlePanel=true;self.monitor.scope = .rewards
                        DispatchQueue.main.asyncAfter(deadline:.now()+0.65){
                            self.save("benefits-light")
                            if self.monitor.audit || CommandLine.arguments.contains("--verify-layout") {self.finishAudit();return}
                            self.verifyRewards()
                        }
                    }
                }
            }
        }
        }
    }
    private func finishAudit(){
        monitor.scope = .all;popover.contentViewController?.view.appearance=nil
        if popover.isShown {item.button?.performClick(nil)}
        save("closed");qaFolder=nil;popover.behavior = .transient;monitor.audit=false
    }
    private func verifyRewards(){
        self.monitor.googlePanel=false;self.monitor.scope = .rewards
        DispatchQueue.main.asyncAfter(deadline:.now()+0.45){
            self.save("rewards-light");self.monitor.scope = .all
            DispatchQueue.main.asyncAfter(deadline:.now()+0.55){
                self.save("overview-light");self.popover.contentViewController?.view.appearance=nil
                if self.popover.isShown {self.item.button?.performClick(nil)}
                self.save("closed");self.qaFolder=nil;self.popover.behavior = .transient
            }
        }
    }
    private func save(_ label:String){
        guard let folder=qaFolder, let b=item.button, let v=popover.contentViewController?.view else{return}
        let frame=b.window?.frame ?? .zero
        if label=="closed",let rep=b.bitmapImageRepForCachingDisplay(in:b.bounds){
            b.cacheDisplay(in:b.bounds,to:rep);try? rep.representation(using:.png,properties:[:])?.write(to:folder.appendingPathComponent("status-button.png"),options:.atomic)
        }
        var report:[String:Any]=["detected":monitor.reports.compactMapValues{r in r.detected?.isEmpty==false ? r.detected : nil},"states":monitor.reports.mapValues{$0.error ?? "ok"},"statusVisible":item.isVisible,"statusTitle":b.title,"hasImage":b.image != nil,"popoverHeight":popover.contentSize.height,"statusFrame":NSStringFromRect(frame),"policy":NSApp.activationPolicy().rawValue,"popoverShown":popover.isShown,"windowVisible":v.window?.isVisible ?? false,"scope":monitor.scope.rawValue,"active":monitor.active.map(\.id),"other":monitor.pending.map(\.id),"width":v.bounds.width,"height":v.bounds.height,"loginEnabled":monitor.login,"time":stamp(Date(),"yyyy-MM-dd HH:mm:ss")]
        report["consentPanel"]=monitor.editingPrivacy;report["approved"]=monitor.allowed.count;report["automatic"]=monitor.auto;report["independentProfiles"]=monitor.accounts.count
        report["net"]=monitor.reports["openaiAPI"]?.net ?? "unknown"
        report["allowance"]=monitor.reports["openaiAPI"]?.allowance ?? "unknown"
        report["studio"]=monitor.reports["geminiAPI"]?.eligible ?? "unknown"
        if let g=monitor.reports["googleBenefits"] {
            report["oneDetails"]=g.detailsRead;report["oneTotal"]=g.listed;report["visibleAccounts"]=g.accountCount
            report["confirmedButtons"]=(g.rows ?? []).filter{$0.offer==true && $0.target=="benefit"}.count
        }
        report["openaiSnapshot"]=monitor.reports["openaiAPI"]?.stale ?? false
        for key in ["geminiAPI","openaiAPI","codex","googleBenefits","chatgpt"] {
            report[key]=monitor.reports[key]?.rows?.map{[$0.label,$0.display,$0.endDate ?? $0.resetLabel(Date())].joined(separator:" ")} ?? []
        }
        report["rewards"]=monitor.rewards.map{$0.id+" | "+$0.state+" | "+$0.detail}
        report["rewardAuto"]=false
        report["grokWebRows"]=monitor.reports["grokWeb"]?.rows?.map{$0.label+" "+$0.display+" "+$0.resetLabel(Date())} ?? []
        report["grokUsage"]=monitor.reports["grokWeb"]?.parts?.map{$0.label+" "+$0.display} ?? []
        report["grokCLI"]=monitor.reports["grok"]?.rows?.map{$0.label+" "+$0.display+" "+$0.resetLabel(Date())} ?? []
        try? JSONSerialization.data(withJSONObject:report,options:[.prettyPrinted,.sortedKeys]).write(to:folder.appendingPathComponent(label+".json"),options:.atomic)
        if popover.isShown,let rep=v.bitmapImageRepForCachingDisplay(in:v.bounds){v.layoutSubtreeIfNeeded();v.cacheDisplay(in:v.bounds,to:rep);try? rep.representation(using:.png,properties:[:])?.write(to:folder.appendingPathComponent(label+".png"),options:.atomic)}
    }
}
@main private struct Entry {
    @MainActor static func main(){let app=NSApplication.shared;let delegate=Accessory();app.delegate=delegate;withExtendedLifetime(delegate){app.run()}}
}
