from playwright.sync_api import sync_playwright
from pathlib import Path
import tempfile,zipfile,re
with sync_playwright() as pw:
 b=pw.chromium.launch()
 p=b.new_page(viewport={"width":1440,"height":950})
 p.set_default_timeout(6500)
 errors=[]
 p.on("pageerror",lambda e: errors.append(str(e)))
 p.on("dialog",lambda d:d.accept())
 api="**/2027.json"
 p.route(api,lambda route:route.abort())
 p.add_init_script("if(!localStorage.getItem('community-scheduler:selected'))localStorage.setItem('community-scheduler:selected','2027')")
 p.goto("http://127.0.0.1:5187/")
 p.get_by_text("重新載入",exact=True).wait_for()
 assert p.locator(".cell").count()==0
 p.unroute(api)
 with p.expect_response(api) as response:
  p.get_by_text("重新載入",exact=True).click()
 assert response.value.ok
 p.locator(".cell").first.wait_for()
 p.locator(".coach").get_by_text("選擇排班年度",exact=True).wait_for()
 p.get_by_text("結束導覽",exact=True).click()
 p.evaluate("""() => {
 const key='community-scheduler:2027:v1', state=JSON.parse(localStorage.getItem(key))
 delete state.calendar; delete state.synced; state.off=[59]; state.locks=[3]
 localStorage.setItem(key,JSON.stringify(state))
 }""")
 p.reload()
 p.locator(".cell").first.wait_for()
 assert p.locator(".coach").count()==0
 assert p.evaluate("""() => {
 const state=JSON.parse(localStorage.getItem('community-scheduler:2027:v1'))
 return state.synced>0 && state.off.includes(59) && state.locks.includes(3)
 }""")
 p.evaluate("localStorage.removeItem('community-scheduler:2027:v1')")
 p.reload()
 p.wait_for_load_state("networkidle")
 def click(t): p.get_by_text(t,exact=True).first.click()
 def snap(name):
  p.screenshot(path=name+".png",full_page=True)
  assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
 snap('desktop')
 click("設定全年")
 click("儲存週休")
 p.locator(".month").select_option("12")
 p.locator(".cell").nth(22).click()
 click("單次調休")
 assert p.locator(".cell").nth(25).is_disabled()
 assert p.locator(".cell").nth(23).is_enabled(), p.locator(".cell").nth(23).inner_text()
 p.locator(".cell").nth(23).click()
 assert "週休" in p.locator(".cell").nth(23).inner_text()
 assert "出勤" in p.locator(".cell").nth(22).inner_text()
 assert "出勤" in p.locator(".cell").nth(24).inner_text()
 p.locator(".month").select_option("2")
 attendance=p.locator(".stats > .k0 b")
 full_days=float(attendance.inner_text().split()[0])
 p.locator(".cell.k0").first.click()
 p.get_by_label("出勤時段").select_option("am")
 assert p.get_by_label("加班時段").count()==0
 click("儲存出勤")
 assert "上午出勤" in p.locator(".cell.k0").first.inner_text()
 assert float(attendance.inner_text().split()[0])==full_days-0.5
 assert "上午出勤" in p.locator("article").text_content()
 p.locator(".cell.k1").first.click()
 p.get_by_label("加班時段").select_option("full")
 click("儲存加班")
 assert "全天加班" in p.locator(".cell.k1").first.inner_text()
 p.locator(".cell").nth(3).click()
 p.get_by_label("加班時段").select_option("pm")
 click("儲存加班")
 assert "加班 1.5 天" in p.locator(".attendance-summary").inner_text()
 p.reload()
 p.locator(".month").select_option("2")
 assert "下午加班" in p.locator(".cell").nth(3).inner_text()
 click("年度假日管理")
 assert "免補假" in p.locator(".entry").nth(1).inner_text()
 assert "安排補假" not in p.locator(".entry").nth(1).inner_text()
 click("月排班")
 p.locator(".cell").nth(3).click()
 p.get_by_label("加班時段").select_option("")
 click("儲存加班")
 p.locator(".cell").nth(3).click()
 click("列為國定假日")
 assert "國定假日" in p.locator(".cell").nth(3).inner_text()
 p.reload()
 p.wait_for_load_state("networkidle")
 click("年度假日管理")
 assert "初二" in p.locator(".ledger").inner_text()
 click("改回週休並補假")
 assert "待補假" in p.locator(".entry").nth(1).inner_text()
 click("月排班")
 p.locator(".month").select_option("2")
 p.locator(".cell.k0").nth(1).click()
 click("設為代班")
 p.reload()
 p.wait_for_load_state("networkidle")
 p.locator(".month").select_option("2")
 assert p.locator(".cell.k5").count()==1
 p.set_viewport_size({"width":390,"height":844})
 snap('phone')
 p.set_viewport_size({"width":1440,"height":950})
 click("年度假日管理")
 p.locator('.entry input').nth(1).click()
 assert not p.locator('.entry input').nth(1).is_checked()
 p.locator('.entry input').nth(1).click()
 click('月排班')
 p.locator(".pending").first.click()
 p.locator(".month").select_option("3")
 p.locator(".available").first.click()
 assert p.locator(".cell.k4,.cell.k3").count()>0
 click("鎖定月份")
 click("解除鎖定")
 click('系統設定')
 with p.expect_download() as z: click('下載 JSON 備份')
 path=z.value.path()
 click("清空本年度資料")
 click("系統設定")
 p.locator('input[type=file]').set_input_files(path)
 p.locator(".month").wait_for()
 for n in (2,3):
  p.locator(".month").select_option(str(n))
  for t in ['Excel','PDF']:
   click('匯出班表')
   with p.expect_download(timeout=15000) as z: click('下載 '+t)
   f=z.value.path()
   if t=='Excel':
    with zipfile.ZipFile(f) as a:
     xml=a.read("xl/worksheets/sheet1.xml")
     assert xml.count(b'<row ')==(30 if n==2 else 33)
     assert b'portrait' in xml
     if n==2:
      strings=a.read("xl/sharedStrings.xml")
      assert "上午出勤".encode() in strings and "全天加班".encode() in strings
   else:assert len(re.findall(rb'/Type\s*/Page\b',f.read_bytes()))==1
   print(n,t,f.stat().st_size)
  assert len(re.findall(rb'/Type\s*/Page\b',p.pdf(prefer_css_page_size=True)))==1
 print(errors)
 assert not errors
 p.set_viewport_size({"width":390,"height":844})
 for y in [2024,2025,2026,2027]:
  if y==2024:
   p.evaluate("localStorage.removeItem('community-scheduler:guide-dismissed')")
  with p.expect_response("**/"+str(y)+".json") as resp:
   p.get_by_label("選擇年份").select_option(str(y))
  assert resp.value.ok
  p.locator(".month").select_option("2")
  assert p.locator(".cell").count()==(29 if y==2024 else 28)
  assert p.locator("article h2").inner_text().find(str(y-1911)+"年2月")>=0
  assert p.locator(".onboard").count()==(0 if y==2027 else 1)
  if y==2024:
   snap("leap")
   assert p.locator(".coach").count()==1
   click("使用 2024 年")
   click("使用 2 月")
   click("設定固定週休")
   click("儲存週休")
   click("查看年度假日")
   click("回月曆看待安排")
   p.screenshot(path="tour-mobile.png")
   click("下一步")
   click("下一步")
   click("下一步")
   click("回月曆看匯出")
   click("完成導覽")
   assert p.locator(".coach").count()==0
   p.reload()
   p.locator(".cell").first.wait_for()
   assert p.locator(".coach").count()==0
   click("操作指南")
   click("結束導覽")
  click("年度假日管理")
  print(y,p.get_by_text("春節連休",exact=False).first.inner_text())
  assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
 b.close()
