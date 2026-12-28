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
        check(m.pendingCheckIns.isEmpty && !m.googleAlerts,"legacy grants")
        m.manual();m.tick();m.checkAccount("google");m.checkGoogle();m.showGoogle();m.refresh(force:true);m.toggleAuto()
        m.checkReward("zcodeRewards",claim:true);m.checkReward("minimaxDaily",claim:false)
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
        check(m.pendingCheckIns.map(\.id)==["minimaxDaily"] && !m.web,"status is not consent to claim")
        check(m.scope == .rewards && !m.googlePanel && m.refreshDisabled,"rewards-only consent lands on the actionable tab")
        p.set(true,forKey:"reward.v2.minimaxDaily");p.set(true,forKey:"refresh.v2.auto")
        let onlyRewards=Monitor();onlyRewards.begin();onlyRewards.tick();onlyRewards.showGoogle();onlyRewards.stop()
        check(onlyRewards.scope == .rewards && !onlyRewards.googlePanel && onlyRewards.canEdit,"rewards-only relaunch remains idle")
        check(onlyRewards.rewardRunning.isEmpty && p.object(forKey:"reward.v2.minimaxDaily")==nil,"old auto claims inert on launch and wake")
        let today=Date();let tomorrow=Calendar.current.date(byAdding:.day,value:1,to:today)!
        var daily=rewardDefaults[1];daily.checkedAt=today.timeIntervalSince1970;daily.state="unconfirmed"
        m.now=today;m.replaceReward(daily)
        check(m.pendingCheckIns.count==1 && m.canEdit,"no receipt is not success")
        daily.state="claimed";m.replaceReward(daily)
        check(m.pendingCheckIns.count==1,"claimed without a positive receipt is still pending")
        daily.claimed=true;m.replaceReward(daily)
        let reopened=Monitor();reopened.updateCheckInDay(today)
        check(m.pendingCheckIns.isEmpty && reopened.pendingCheckIns.isEmpty,"receipt survives same-day restart")
        reopened.updateCheckInDay(tomorrow)
        check(reopened.pendingCheckIns.count==1 && reopened.rewards[1].checkedAt==nil && reopened.canEdit,"daily rollover never launches an app")
        m.replaceReward(daily)
        m.privacy();m.draft=[];m.applyPrivacy()
        check(m.editingPrivacy && m.allowed.isEmpty && p.object(forKey:"checkIn.confirmed.minimaxDaily")==nil,"revoke all")
        // Policy tests exercise the same scheduler as startup, wake, open and the Google tab.
        let model=Monitor();model.login=false;model.draft=["gemini","googleBenefits","chatgpt","openaiAPI"];model.draftAuto=true;model.applyPrivacy()
        check(model.auto && model.canEdit && model.reports.count==4 && !model.shared,"opted-in sync starts without unapproved access")
        model.privacy();model.draft.insert("minimaxDaily");model.applyPrivacy()
        check(model.auto && model.rewardRunning.isEmpty,"changing permissions retains explicit auto selection, never launches clients")
        let account=WebIdentity(id:UUID(),group:"google",number:1)
        model.accounts=[account];model.current["google"]=account.id
        check(!model.canResume(account),"saved account alone does not authorize a background browser")
        model.allowed.insert("backgroundProfiles")
        check(model.canResume(account),"explicitly selected account can reuse its own session")
        model.auto=false;check(!model.canResume(account),"manual mode cannot spawn a browser")
        model.current["google"]=UUID();model.auto=true
        check(!model.canResume(account),"no background read of an unselected profile")
        model.allowed.remove("backgroundProfiles")
        let source={ (id:String) in Source.list.first{$0.id==id}! }
        let later=today.addingTimeInterval(7200)
        for id in ["googleBenefits","gemini","openaiAPI"] {
            var r=Report.failed(id,"浏览器会话未确认");r.authRequired=true;model.record(r)
            check(!model.due(source(id),at:later,opening:true,benefits:true),"no automatic verification loop for "+id)
        }
        check(!model.googleCheckDue(at:later),"Google panel cannot force a blocked login")
        let afterRestart=Monitor();afterRestart.begin();afterRestart.tick();afterRestart.showGoogle();afterRestart.stop()
        check(afterRestart.paused.count==3 && afterRestart.reports["openaiAPI"]?.authRequired==true && afterRestart.canEdit,"sign-in pause survives relaunch")
        let blockedTime=model.paused["openaiAPI"]
        model.manual()
        check(model.reports["openaiAPI"]?.authRequired==true && model.reports["openaiAPI"]?.checkedAt==blockedTime && model.reports["gemini"]?.authRequired==true,"global manual refresh also skips verification loops")
        model.refresh(force:true,one:"openaiAPI",align:true)
        check(model.reports["openaiAPI"]?.error?.contains("独立账号")==true && model.reports["gemini"]?.authRequired==true,"explicit retry targets only its own source")
        var blocked=Report.failed("openaiAPI","浏览器会话未确认");blocked.authRequired=true;model.record(blocked)
        let restoredTime=model.paused["openaiAPI"]
        model.privacy();model.draft.remove("chatgpt");model.applyPrivacy()
        check(model.reports["openaiAPI"]?.authRequired==true && model.reports["openaiAPI"]?.checkedAt==restoredTime,"changing sibling permissions preserves the original pause and timestamp")
        model.privacy();model.draft.insert("chatgpt");model.applyPrivacy()
        model.running.insert("chatgpt");model.addAccount("openai");model.running.remove("chatgpt")
        check(model.accounts.count==1 && model.canEdit,"busy groups cannot create orphan profiles")
        let failure=Report.failed("chatgpt","查询超时");model.record(failure)
        check(!model.due(source("chatgpt"),at:failure.date.addingTimeInterval(59),opening:true) && model.due(source("chatgpt"),at:failure.date.addingTimeInterval(60)),"transient retry while other sources paused")
        model.record(failure)
        check(!model.due(source("chatgpt"),at:failure.date.addingTimeInterval(61)) && model.due(source("chatgpt"),at:failure.date.addingTimeInterval(120)),"transient failures back off")
        let limited=Report.failed("chatgpt","读取受限，稍后再试");model.record(limited)
        check(!model.due(source("chatgpt"),at:limited.date.addingTimeInterval(901),opening:true),"opening menu respects server rate limiting")
        let decoder=JSONDecoder()
        func metric(_ body:String)throws->Metric {try decoder.decode(Metric.self,from:Data(body.utf8))}
        let utc=try metric(#"{"label":"每周共享额度","percent":42,"resetDate":"2032-12-19","resetZone":"UTC"}"#)
        let beforeUTC=Date(timeIntervalSince1970:1987027200-1)
        check(utc.resetLabel(beforeUTC)=="2032/12/19 UTC 重置" && en.text(utc.resetLabel(beforeUTC))=="Resets 2032/12/19 UTC","Grok preserves UTC day without inventing hour")
        check(!utc.expired(beforeUTC.addingTimeInterval(86400)) && utc.expired(beforeUTC.addingTimeInterval(86401)),"calendar-only deadline in provider zone")
        check(utc.compactDeadline(beforeUTC,.english)=="Resets (UTC)\n2032/12/19","compact English date keeps UTC and action together")
        let estimate=try metric(#"{"label":"每周","percent":10,"reset":1987027200,"estimated":true}"#)
        check(estimate.resetLabel(beforeUTC).hasSuffix("预计重置") && en.text(estimate.resetLabel(beforeUTC)).hasPrefix("Est. reset"),"estimate labelled in both languages")
        check(estimate.compactDeadline(beforeUTC,.chinese).split(separator:"\n").last?.hasSuffix(" 预计重置")==true,"compact date never splits the reset verb")
        let missing=try metric(#"{"label":"当前"}"#), clock=try metric(#"{"label":"当前","resetText":"12:00"}"#)
        check(missing.resetLabel(today)=="截止日期未提供" && clock.resetLabel(today).contains("日期未知"),"unknown dates never blank, no guessed day")
        let grant=try metric(#"{"label":"赠金","endDate":"2032-12-19"}"#)
        check(grant.resetLabel(today)=="2032/12/19 到期","billing expiry not reset")
        let ok=Report(id:"gemini",checkedAt:beforeUTC.timeIntervalSince1970,rows:[estimate],sub:nil,note:nil,error:nil,stale:nil)
        model.record(ok)
        check(model.paused["gemini"]==nil && model.due(source("gemini"),at:beforeUTC.addingTimeInterval(2)),"success unblocks only this source and crossing resets trigger a fresh read")
        check(!model.due(source("gemini"),at:beforeUTC),"no premature refresh")
        model.privacy();model.draft=[];model.applyPrivacy()
        check(model.paused.isEmpty && !model.auto && p.object(forKey:"sync.v2.paused")==nil,"revoke clears pauses and auto mode")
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