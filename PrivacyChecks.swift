// Only compiled by privacy-check.sh. No app defaults, real accounts or network.
private enum TestStore {
    static let name="test.yuguang."+UUID().uuidString
    static let prefs=UserDefaults(suiteName:name)!
}
@main private struct PrivacyChecks {
    @MainActor static func main() throws {
        var total=0
        func check(_ ok:Bool,_ message:String){precondition(ok,message);total+=1}
        let p=TestStore.prefs
        defer {p.removePersistentDomain(forName:TestStore.name)}
        p.set(true,forKey:"autoClaim.workbuddyDaily");p.set(true,forKey:"googleBenefitAlerts")
        p.set(false,forKey:"manualOnly");p.set(false,forKey:"webOff")
        let m=Monitor();m.login=false
        check(m.accounts.isEmpty,"unexpected environment")
        check(AppLanguage.saved(in:p,preferred:["zh-Hans-TW"]) == .chinese,"Chinese system default")
        check(AppLanguage.saved(in:p,preferred:["en-GB","zh-CN"]) == .english,"primary language wins")
        p.set("unknown",forKey:AppLanguage.key)
        check(AppLanguage.saved(in:p,preferred:["fr"]) == .english,"unknown value falls back safely")
        m.draft=["chatgpt"];m.setLanguage(.chinese)
        var updates=[AppLanguage]()
        m.languageChanged={updates.append($0)}
        m.setLanguage(.english);m.setLanguage(.english)
        check(updates == [.english] && m.language.text("来源")=="Sources","live update exactly once")
        check(m.draft==["chatgpt"] && m.allowed.isEmpty && m.editingPrivacy && !m.auto && m.canEdit,"language never grants access")
        check(Monitor().language == .english && AppLanguage.saved(in:p,preferred:["zh"]) == .english,"stored choice overrides system")
        let en=AppLanguage.english
        check(en.text("尚未选择来源")=="No sources selected" && en.text("已选 2 项 · 随时可撤销")=="2 selected · Revoke anytime","consent")
        check(en.text("1 天 2 小时后重置")=="Resets in 1d 2h" && en.text("今天 12:30 重置")=="Resets today at 12:30","reset labels")
        check(en.text("上次核对 · 净余额 $0.00")=="Last check · Net balance $0.00","amount preserved")
        check(en.text("会员明细 1/2 · 已核实 0 个领取入口，需确认资格")=="Benefits 1/2 · Offers found: 0. Check eligibility.","benefits")
        check(en.text("外部模型 v1")=="外部模型 v1" && en.text("37%")=="37%","unknown labels and percentages unchanged")
        check(en.text("Google · AI Studio 月赠")=="Google · AI Studio monthly credits" && en.text("ZCode 有新奖励")=="ZCode has a new reward","notification titles")
        m.draft=[]
        m.begin();defer {m.stop()}
        check(m.editingPrivacy && m.allowed.isEmpty && !m.web && !m.shared && !m.auto,"upgrade must be inert")
        check(!m.rewardAutoOn("workbuddyDaily") && !m.googleAlerts,"legacy grants")
        m.manual();m.tick();m.checkAccount("google");m.checkGoogle();m.showGoogle();m.refresh(force:true);m.toggleAuto()
        m.claimReward("zcodeRewards");m.ensureRewards(force:true);m.setRewardAuto("minimaxDaily",true)
        check(m.canEdit && m.reports.isEmpty && m.rewardRunning.isEmpty && !m.auto,"cold launch or force bypass")
        m.draft=["chatgpt","claudeWeb","unknown"];m.applyPrivacy()
        check(m.allowed==["chatgpt"] && m.enabled.map(\.id)==["chatgpt"] && !m.auto,"minimum grant")
        m.refresh(force:true)
        check(m.reports.count==1 && m.reports["chatgpt"]?.error?.contains("独立账号")==true && m.canEdit,"no shared fallback")
        let before=m.reports["chatgpt"]?.checkedAt
        let selected=m.current, tab=m.scope
        m.setLanguage(.chinese)
        check(m.language.text("来源")=="来源" && Monitor().language == .chinese,"switch back and reload")
        check(m.allowed==["chatgpt"] && m.current==selected && m.scope==tab && m.reports["chatgpt"]?.checkedAt==before && m.canEdit && !m.auto,"language does not refetch or reset")
        m.privacy();m.draft=["gemini"];m.cancelPrivacy()
        check(m.allowed==["chatgpt"] && m.draft==m.allowed,"cancel must not change permissions")
        m.privacy();m.draft=["gemini","googleBenefits"];m.applyPrivacy()
        check(m.reports.isEmpty && !m.hasGroup("openai") && m.hasGroup("google"),"revoke must evict reports")
        m.current["google"]=UUID();m.checkAccount("google")
        check(Set(m.reports.keys)==["gemini","googleBenefits"] && m.canEdit,"only approved sources; offline account isolation")
        check(!m.googleCheckDue(at:Date()) && m.googleCheckDue(at:Date().addingTimeInterval(61)),"unapproved Google sources cannot force another read")
        let restored=Monitor();check(restored.allowed==m.allowed && !restored.shared && !restored.auto,"per-source persistence")
        p.set(true,forKey:"refresh.v2.auto")
        check(Monitor.shouldAutoStart([]) && !Monitor.shouldAutoStart(["--verify-layout"]),"layout launch suppresses scheduled reads without changing preferences")
        p.set(false,forKey:"refresh.v2.auto")
        m.privacy();m.draft=["sharedChrome","claudeWeb"];m.applyPrivacy()
        check(m.shared && m.enabled.map(\.id)==["claudeWeb"] && m.reports.isEmpty,"shared is opt-in")
        m.privacy();m.draft=["minimaxDaily"];m.applyPrivacy()
        check(!m.rewardAutoOn("minimaxDaily") && !m.web,"status is not consent to claim")
        check(m.scope == .rewards && !m.googlePanel && m.refreshDisabled,"rewards-only consent lands on the actionable tab")
        let onlyRewards=Monitor();onlyRewards.begin();onlyRewards.stop()
        check(onlyRewards.scope == .rewards && !onlyRewards.googlePanel && onlyRewards.canEdit,"rewards-only relaunch remains idle")
        m.setRewardAuto("minimaxDaily",true)
        check(m.rewardAutoOn("minimaxDaily") && m.canEdit,"manual mode pauses claims")
        m.privacy();m.draft=[];m.applyPrivacy()
        check(m.editingPrivacy && !m.rewardAutoOn("minimaxDaily") && m.allowed.isEmpty,"revoke all")
        m.confirmReset=false;m.clearPrivateData()
        check(p.object(forKey:"manualOnly") != nil,"reset requires confirmation")
        m.confirmReset=true;m.clearPrivateData()
        check(p.object(forKey:AppLanguage.key)==nil && m.language==AppLanguage.saved(in:p),"full reset removes language")
        check(p.object(forKey:"manualOnly")==nil && p.object(forKey:"privacy.v2.sources")==nil && m.accounts.isEmpty,"reset preferences")
        let fm=FileManager.default, root=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true).resolvingSymlinksInPath()
        let valid=root.appendingPathComponent("google-"+UUID().uuidString,isDirectory:true)
        let other=root.appendingPathComponent("openai-"+UUID().uuidString,isDirectory:true)
        let link=root.appendingPathComponent("google-"+UUID().uuidString,isDirectory:true)
        for dir in [valid,other] {try fm.createDirectory(at:dir,withIntermediateDirectories:false)}
        try fm.createSymbolicLink(at:link,withDestinationURL:other)
        var moves=0
        func attempt(_ urls:[URL])->Bool {do{try ProfileCleanup.move(urls,root:root){_ in moves+=1};return true}catch{return false}}
        check(!attempt([valid,link]) && moves==0,"preflight rejects linked folders")
        check(!attempt([root.appendingPathComponent("unrelated")]),"reject unknown path")
        check(!attempt([root.deletingLastPathComponent().appendingPathComponent(valid.lastPathComponent)]),"outside root")
        try Data().write(to:valid.appendingPathComponent("SingletonLock"))
        check(!attempt([valid]) && moves==0,"lock protects active session")
        check(attempt([other]) && moves==1,"single registered profile only")
        let gone=root.appendingPathComponent("google-"+UUID().uuidString,isDirectory:true)
        check(attempt([gone]) && moves==1,"missing folder idempotent")
        print("Swift privacy checks passed: \(total)")
    }
}