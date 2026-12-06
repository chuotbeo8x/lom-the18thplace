import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl=process.env.LOM_BROWSER_BASE_URL || 'http://127.0.0.1:3000';
const runId=process.env.LOM_ACCEPTANCE_ID || process.env.GITHUB_RUN_ID;
const executionId=process.env.GITHUB_RUN_ID || runId;
const attempt=process.env.GITHUB_RUN_ATTEMPT || '1';
if(!runId || !executionId) throw new Error('GITHUB_RUN_ID or LOM_ACCEPTANCE_ID required');
const ownerEmail=process.env.LOM_UAT_OWNER_EMAIL || `uat-full-owner-${executionId}-a${attempt}@gmail.com`;
const ownerPassword=process.env.LOM_UAT_OWNER_PASSWORD || `UatFull-${executionId}-A${attempt}-Owner!Aa9`;
const tag=`UAT-FULL-${runId}-R${executionId}-A${attempt}`;
const browserStaffEmail=`uat-full-browser-staff-${runId}-r${executionId}-a${attempt}@example.test`;
const browserStaffPassword=`UatFull-${runId}-R${executionId}-A${attempt}-Browser!Aa9`;
const browserStaffName=`${tag} Browser Staff`;
const skipEdgeProvision=process.env.LOM_BROWSER_SKIP_EDGE_PROVISION==='true';
const tempGateEmail=process.env.LOM_TEMP_GATE_EMAIL || '';
const tempGatePassword=process.env.LOM_TEMP_GATE_PASSWORD || '';
const results=[];
const shots=process.env.LOM_BROWSER_SCREENSHOT_DIR;

const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:900}});
const page=await context.newPage();
page.on('console',msg=>{if(msg.type()==='error') console.error('BROWSER_CONSOLE_ERROR',msg.text());});
page.on('pageerror',err=>console.error('BROWSER_PAGE_ERROR',err.message));

async function check(name,fn){
  try{await fn();results.push({name,status:'PASS'});console.log('BROWSER_PASS',name);}
  catch(e){results.push({name,status:'FAIL',error:e instanceof Error?e.message:String(e)});console.error('BROWSER_FAIL',name,e instanceof Error?e.message:String(e));throw e;}
}
async function login(email,password){
  await page.goto(baseUrl,{waitUntil:'domcontentloaded'});
  await page.locator('input[type="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.getByRole('button',{name:'Đăng nhập'}).click();
  await page.getByText('The 18th Place',{exact:true}).first().waitFor({state:'visible',timeout:20000});
}
async function logout(){
  // Keep shared auth state transitions deterministic; mobile off-canvas logout/navigation is covered separately.
  await page.setViewportSize({width:1440,height:900});
  const desktop=page.getByRole('button',{name:'Đăng xuất'}).first();
  await desktop.waitFor({state:'visible',timeout:15000});
  await desktop.click();
  await page.getByRole('button',{name:'Đăng nhập'}).waitFor({state:'visible',timeout:15000});
}
async function nav(label){
  const direct=page.getByText(label,{exact:true});
  const visible=await direct.all();
  for(const el of visible){if(await el.isVisible()){await el.click();return;}}
  const menu=page.getByRole('button',{name:'Mở menu chính'});
  if(await menu.count() && await menu.isVisible()){await menu.click();const item=page.getByText(label,{exact:true});await item.last().click();return;}
  throw new Error('Navigation item unavailable: '+label);
}
async function shot(name){if(shots) await page.screenshot({path:`${shots}/${name}.png`,fullPage:true});}

await check('Browser auth: invalid credentials show error without stale app',async()=>{
  await page.goto(baseUrl,{waitUntil:'domcontentloaded'});
  await page.locator('input[type="email"]').first().fill(ownerEmail);
  await page.locator('input[type="password"]').first().fill(ownerPassword+'-wrong');
  await page.getByRole('button',{name:'Đăng nhập'}).click();
  await page.locator('p[role="alert"]').waitFor({state:'visible',timeout:15000});
  assert.ok(await page.getByRole('button',{name:'Đăng nhập'}).isVisible());
});
await check('Browser auth: valid Owner login and bootstrap',async()=>{
  await page.locator('input[type="password"]').first().fill(ownerPassword);
  await page.getByRole('button',{name:'Đăng nhập'}).click();
  await page.getByText('Tổng quan hôm nay',{exact:true}).first().waitFor({state:'visible',timeout:20000});
});

if(tempGateEmail && tempGatePassword){
  await check('Browser auth: temporary password forces password-change gate without leaking operational UI',async()=>{
    await logout();
    await page.locator('input[type="email"]').first().fill(tempGateEmail);
    await page.locator('input[type="password"]').first().fill(tempGatePassword);
    await page.getByRole('button',{name:'Đăng nhập'}).click();
    await page.getByRole('heading',{name:'Đổi mật khẩu'}).waitFor({state:'visible',timeout:20000});
    assert.equal(await page.locator('nav[aria-label="Điều hướng chính"]').count(),0,'Nav leaked into password-change gate');
    assert.equal(await page.getByRole('button',{name:'Đổi mật khẩu và tiếp tục'}).count(),1);
    await page.getByRole('button',{name:'Đăng xuất'}).click();
    await page.getByRole('button',{name:'Đăng nhập'}).waitFor({state:'visible',timeout:15000});
    await login(ownerEmail,ownerPassword);
    await page.getByText('Tổng quan hôm nay',{exact:true}).first().waitFor({state:'visible',timeout:20000});
  });
}

await check('Desktop navigation: every reachable Owner primary view and new pricing/finance tabs render',async()=>{
  const labels=['Tổng quan hôm nay','Cơ sở vật chất','Không gian & Phòng','Lịch vận hành','Đặt chỗ & Nhận phòng','Nhiệm vụ & Công việc','Bảo trì & Sự cố','Tài sản & Thiết bị','Vật tư tiêu hao','Tài chính','Nhân sự & Phân công','Nhật ký hoạt động'];
  for(const label of labels){await nav(label);await page.waitForTimeout(150);assert.ok((await page.locator('main').innerText()).length>10,label);}
  await nav('Không gian & Phòng');
  await page.getByRole('tab',{name:'Giá ngày lễ & Khuyến mãi'}).click();
  await page.getByRole('tab',{name:'Mã giảm giá (Voucher)'}).click();
  await page.getByRole('tab',{name:'Danh sách phòng & không gian'}).click();
  await nav('Tài chính');
  await page.getByRole('tab',{name:'Sổ thu chi'}).click();
  await page.getByRole('tab',{name:'Bảo trì & Tài sản'}).click();
  await page.getByRole('tab',{name:'Đối soát kho'}).click();
  await page.getByRole('tab',{name:'Đặt phòng & Công nợ'}).click();
});

await check('Browser Location create form: required/save/canonical reopen surface',async()=>{
  await nav('Cơ sở vật chất');
  await page.getByRole('button',{name:'Thêm cơ sở mới'}).click();
  const modal=page.getByRole('dialog');
  await modal.locator('input').first().fill(`${tag} Browser Location`);
  const inputs=modal.locator('input');
  // Name is first, code is second.
  await inputs.nth(1).fill(`${tag}-BROWSER`);
  await modal.getByRole('button',{name:'Thêm cơ sở mới'}).click();
  await page.getByText(`${tag} Browser Location`,{exact:true}).waitFor({state:'visible',timeout:15000});
});

await check('Browser Booking quote, create + confirm; shipped action surface recorded',async()=>{
  await nav('Đặt chỗ & Nhận phòng');
  await page.getByRole('button',{name:'Tạo đặt chỗ mới'}).click();
  const modal=page.getByRole('dialog');
  const locationCombo=modal.locator('[role="combobox"]').first();
  await locationCombo.click();
  const locationOption=page.locator('[role="listbox"] [role="option"]').filter({hasText:`${tag} Location Alpha`}).first();
  await locationOption.waitFor({state:'visible',timeout:10000});
  await locationOption.click();
  // Select first available Space after Location change.
  const spaceButtons=modal.locator('button[aria-pressed]');
  assert.ok(await spaceButtons.count()>0,'No selectable Spaces');
  const a101Btn=spaceButtons.filter({hasText:'A101'}).first();
  const targetSpaceBtn=(await a101Btn.count()>0)?a101Btn:spaceButtons.first();
  const firstPressed=await targetSpaceBtn.getAttribute('aria-pressed');
  if(firstPressed!=='true') await targetSpaceBtn.click();
  const quoteBtn=modal.getByRole('button',{name:'Tính theo bảng giá'});
  if(await quoteBtn.count()){
    await quoteBtn.click();
    await modal.getByText('Chi tiết tính giá tự động',{exact:false}).waitFor({state:'visible',timeout:15000});
  }
  const textInputs=modal.locator('input[type="text"]');
  await textInputs.first().fill(`${tag} Browser Guest`);
  await modal.getByRole('button',{name:'Xác nhận tạo đặt chỗ'}).click();
  await page.locator('table').getByText(`${tag} Browser Guest`,{exact:true}).waitFor({state:'visible',timeout:15000});
  const row=page.locator('table').getByText(`${tag} Browser Guest`,{exact:true}).locator('xpath=ancestor::tr');
  await row.getByRole('button',{name:'Xác nhận'}).click();
  await row.getByRole('button',{name:/Nhận phòng/}).waitFor({state:'visible',timeout:15000});
  const hasNoShow=await row.getByRole('button',{name:/no.?show|vắng mặt|không đến/i}).count();
  const hasEdit=await row.getByRole('button',{name:/chỉnh sửa|sửa/i}).count();
  console.log('BROWSER_BOOKING_ACTION_SURFACE',JSON.stringify({hasNoShow:hasNoShow>0,hasEdit:hasEdit>0}));
});

await check('Browser People provisioning/verification creates or validates real synthetic login',async()=>{
  await nav('Nhân sự & Phân công');
  if(!skipEdgeProvision){
    await page.getByRole('button',{name:'Thêm nhân sự mới'}).click();
    const modal=page.getByRole('dialog');
    const inputs=modal.locator('input');
    const nameInput=inputs.filter({has:undefined}).nth(0);
    await nameInput.fill(browserStaffName);
    const emailInput=modal.locator('input[type="email"]');
    await emailInput.fill(browserStaffEmail);
    await modal.getByText(/Cho phép đăng nhập/).click();
    await modal.locator('#staff-password').fill(browserStaffPassword);
    // Make the fixture deterministic even when prior UAT Locations remain in the synthetic organization.
    const alphaAssignmentText=modal.getByText(`${tag} Location Alpha (${tag}-A)`,{exact:true});
    await alphaAssignmentText.waitFor({state:'visible',timeout:10000});
    const assignmentList=alphaAssignmentText.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")]');
    const assignmentCheckboxes=assignmentList.locator('input[type="checkbox"]');
    for(let i=0;i<await assignmentCheckboxes.count();i++){
      const checkbox=assignmentCheckboxes.nth(i);
      if(await checkbox.isChecked()) await checkbox.click();
    }
    const alphaAssignment=alphaAssignmentText.locator('xpath=ancestor::label').locator('input[type="checkbox"]');
    await alphaAssignment.check();
    assert.equal(await alphaAssignment.isChecked(),true,'Current-run Location Alpha must be the sole browser staff assignment');
    await modal.getByRole('button',{name:'Lưu'}).click();
  }
  const canonicalEmail=page.getByText(browserStaffEmail,{exact:true});
  await canonicalEmail.waitFor({state:'visible',timeout:20000});
  assert.equal(await canonicalEmail.count(),1,'Browser fixture email must identify exactly one canonical Person card');
  const personCard=canonicalEmail.locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
  assert.equal(await personCard.getByText(browserStaffName,{exact:true}).count(),1,'Unique browser fixture name missing from canonical Person card');
  await logout();
  await login(browserStaffEmail,browserStaffPassword);
  assert.equal(await page.getByText('Cơ sở vật chất',{exact:true}).count(),0,'Housekeeping unexpectedly sees manager Locations nav');
  await logout();
  await login(ownerEmail,ownerPassword);
});

await check('Location selector: switch scope and reload never retains stale cross-account data',async()=>{
  const selector=page.locator('button[aria-expanded]').first();
  await selector.click();
  const alpha=page.getByText(`${tag} Location Alpha`,{exact:true});
  await alpha.last().click();
  await page.waitForTimeout(300);
  assert.ok((await page.locator('body').innerText()).includes(`${tag} Location Alpha`));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByText('The 18th Place',{exact:true}).first().waitFor({state:'visible',timeout:20000});
  assert.ok(!(await page.locator('body').innerText()).includes(browserStaffEmail),'Previous-account email leaked after Owner reload');
});

await check('Browser role/viewport matrix: exact nav projection and scoped Locations',async()=>{
  const widths=[320,390,430,768,1024,1440];
  const ownerNav=['Tổng quan hôm nay','Cơ sở vật chất','Không gian & Phòng','Lịch vận hành','Đặt chỗ & Nhận phòng','Nhiệm vụ & Công việc','Bảo trì & Sự cố','Tài sản & Thiết bị','Vật tư tiêu hao','Tài chính','Nhân sự & Phân công','Nhật ký hoạt động'];
  const multiReceptionNav=['Tổng quan hôm nay','Không gian & Phòng','Lịch vận hành','Đặt chỗ & Nhận phòng','Nhiệm vụ & Công việc','Bảo trì & Sự cố','Vật tư tiêu hao','Nhân sự & Phân công'];
  const locReceptionNav=['Tổng quan cơ sở','Không gian & Phòng','Đặt chỗ & Nhận phòng','Lịch vận hành','Nhiệm vụ & Công việc','Bảo trì & Sự cố','Vật tư tiêu hao','Nhân sự & Phân công'];
  const locHousekeepingNav=['Tổng quan cơ sở','Không gian & Phòng','Lịch vận hành','Nhiệm vụ & Công việc','Bảo trì & Sự cố','Vật tư tiêu hao','Nhân sự & Phân công'];
  const locMaintenanceNav=['Tổng quan cơ sở','Không gian & Phòng','Lịch vận hành','Nhiệm vụ & Công việc','Bảo trì & Sự cố','Tài sản & Thiết bị','Vật tư tiêu hao','Nhân sự & Phân công'];
  const locAccountantNav=['Tổng quan cơ sở','Tài sản & Thiết bị','Vật tư tiêu hao','Tài chính','Nhân sự & Phân công','Nhật ký hoạt động'];
  const locCollaboratorNav=['Tổng quan cơ sở','Nhiệm vụ & Công việc','Vật tư tiêu hao','Nhân sự & Phân công'];
  const roleEmail=(role)=>`uat-full-${role.toLowerCase().replaceAll('_','-')}-${runId}-r${executionId}-a${attempt}@example.test`;
  const rolePassword=(role)=>`UatFull-${runId}-R${executionId}-A${attempt}-${role}!Aa9`;
  const matrix={
    OWNER:{email:ownerEmail,password:ownerPassword,nav:ownerNav,locs:['A','B']},
    ADMIN:{email:roleEmail('ADMIN'),password:rolePassword('ADMIN'),nav:ownerNav,locs:['A','B']},
    MANAGER:{email:roleEmail('MANAGER'),password:rolePassword('MANAGER'),nav:ownerNav,locs:['A','B']},
    RECEPTION:{email:roleEmail('RECEPTION'),password:rolePassword('RECEPTION'),nav:locReceptionNav,locs:['A']},
    HOUSEKEEPING:{email:roleEmail('HOUSEKEEPING'),password:rolePassword('HOUSEKEEPING'),nav:locHousekeepingNav,locs:['A']},
    MAINTENANCE:{email:roleEmail('MAINTENANCE'),password:rolePassword('MAINTENANCE'),nav:locMaintenanceNav,locs:['A']},
    SECURITY:{email:roleEmail('SECURITY'),password:rolePassword('SECURITY'),nav:locHousekeepingNav,locs:['A']},
    ACCOUNTANT:{email:roleEmail('ACCOUNTANT'),password:rolePassword('ACCOUNTANT'),nav:locAccountantNav,locs:['A']},
    COLLABORATOR:{email:roleEmail('COLLABORATOR'),password:rolePassword('COLLABORATOR'),nav:locCollaboratorNav,locs:['A']},
    MULTIROLE:{email:roleEmail('MULTIROLE'),password:rolePassword('MULTIROLE'),nav:multiReceptionNav,locs:['A','B']},
  };
  const locationNames={A:`${tag} Location Alpha`,B:`${tag} Location Beta Updated`};

  for(const [role,spec] of Object.entries(matrix)){
    const roleContext=await browser.newContext({viewport:{width:1440,height:900}});
    const rolePage=await roleContext.newPage();
    try{
      await rolePage.goto(baseUrl,{waitUntil:'domcontentloaded'});
      await rolePage.locator('input[type="email"]').first().fill(spec.email);
      await rolePage.locator('input[type="password"]').first().fill(spec.password);
      await rolePage.getByRole('button',{name:'Đăng nhập'}).click();
      await rolePage.locator('nav[aria-label="Điều hướng chính"]').waitFor({state:'visible',timeout:20000});

      for(const width of widths){
        console.log('BROWSER_ROLE_MATRIX_CASE',role,width);
        await rolePage.setViewportSize({width,height:800});
        await rolePage.waitForTimeout(100);
        const actualWidth=await rolePage.evaluate(()=>window.innerWidth);
        assert.equal(actualWidth,width,`${role}: viewport width did not settle`);
        const overflow=await rolePage.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
        assert.ok(overflow<=2,`${role}: root horizontal overflow ${overflow}px at ${width}`);
        let labels;
        if(width<768){
          const menu=rolePage.getByRole('button',{name:'Mở menu chính'});
          await menu.waitFor({state:'visible',timeout:10000});
          await menu.click();
          const dialog=rolePage.getByRole('dialog',{name:'Menu chính'});
          await dialog.waitFor({state:'visible'});
          labels=await dialog.locator('nav[aria-label="Điều hướng chính trên di động"] button span').allInnerTexts();
          await rolePage.getByRole('button',{name:'Đóng menu chính'}).last().click();
          await dialog.waitFor({state:'hidden'});
        }else{
          const desktopNav=rolePage.locator('nav[aria-label="Điều hướng chính"]');
          await desktopNav.waitFor({state:'visible'});
          labels=await desktopNav.locator('button span').allInnerTexts();
        }
        assert.deepEqual(labels,spec.nav,`${role}: navigation mismatch at ${width}px`);
      }

      await rolePage.setViewportSize({width:1440,height:900});
      await rolePage.locator('nav[aria-label="Điều hướng chính"]').waitFor({state:'visible',timeout:10000});
      const selector=rolePage.locator('button[aria-expanded]').first();
      await selector.click();
      const dropdown=selector.locator('xpath=following-sibling::div[1]');
      await dropdown.waitFor({state:'visible'});
      for(const loc of ['A','B']){
        const present=await dropdown.getByText(locationNames[loc],{exact:true}).count()>0;
        assert.equal(present,spec.locs.includes(loc),`${role}: Location ${loc} scope mismatch`);
      }
      if(shots) await rolePage.screenshot({path:`${shots}/role-${role.toLowerCase()}-1440.png`,fullPage:true});
      console.log('BROWSER_ROLE_MATRIX_PASS',role,JSON.stringify({widths,locations:spec.locs}));
    }finally{
      await roleContext.close();
    }
  }
});

await check('Browser revocation: assigned Location disappears from an existing staff session after Owner removes it',async()=>{
  const staffContext=await browser.newContext({viewport:{width:1440,height:900}});
  const staffPage=await staffContext.newPage();
  try{
    await staffPage.goto(baseUrl,{waitUntil:'domcontentloaded'});
    await staffPage.locator('input[type="email"]').first().fill(browserStaffEmail);
    await staffPage.locator('input[type="password"]').first().fill(browserStaffPassword);
    await staffPage.getByRole('button',{name:'Đăng nhập'}).click();
    await staffPage.locator('nav[aria-label="Điều hướng chính"]').waitFor({state:'visible',timeout:20000});

    let staffSelector=staffPage.locator('button[aria-expanded]').first();
    await staffSelector.click();
    let staffDropdown=staffSelector.locator('xpath=following-sibling::div[1]');
    await staffDropdown.waitFor({state:'visible'});
    assert.equal(await staffDropdown.getByText(`${tag} Location Alpha`,{exact:true}).count(),1,'Browser staff must see assigned Location before revocation');
    await staffSelector.click();

    await page.setViewportSize({width:1440,height:900});
    await nav('Nhân sự & Phân công');
    const staffEmail=page.getByText(browserStaffEmail,{exact:true});
    await staffEmail.waitFor({state:'visible',timeout:15000});
    const card=staffEmail.locator('xpath=ancestor::div[contains(@class,"flex-col") and .//button[contains(.,"Chỉnh sửa hồ sơ")]][1]');
    await card.getByRole('button',{name:/Chỉnh sửa hồ sơ/}).click();
    const editModal=page.getByRole('dialog');
    const alphaText=editModal.getByText(`${tag} Location Alpha (${tag}-A)`,{exact:true});
    const alphaCheckbox=alphaText.locator('xpath=preceding-sibling::input[@type="checkbox"]');
    assert.equal(await alphaCheckbox.isChecked(),true,'Browser staff Location A assignment missing before revocation');
    await alphaCheckbox.click();
    await editModal.getByRole('button',{name:'Lưu'}).click();
    await editModal.waitFor({state:'hidden',timeout:20000});

    await staffPage.reload({waitUntil:'domcontentloaded'});
    const zeroLocationGate=staffPage.getByRole('heading',{name:'Tài khoản chưa được phân quyền cơ sở'});
    await zeroLocationGate.waitFor({state:'visible',timeout:20000});
    await staffPage.getByText('Phiên đăng nhập vẫn hợp lệ nhưng hiện không có cơ sở nào được cấp quyền cho tài khoản này.',{exact:true}).waitFor({state:'visible',timeout:10000});

    // Canonical zero-Location state keeps the authenticated session alive but removes
    // the entire operational shell and all Location-scoped data/action surfaces.
    assert.equal(await staffPage.getByRole('button',{name:'Đăng xuất'}).count(),1,'Authenticated zero-Location gate must retain logout');
    assert.equal(await staffPage.getByRole('button',{name:'Đăng nhập'}).count(),0,'Revoked staff was unexpectedly signed out');
    assert.equal(await staffPage.locator('nav[aria-label="Điều hướng chính"]').count(),0,'Operational navigation leaked into zero-Location gate');
    assert.equal(await staffPage.getByText(`${tag} Location Alpha`,{exact:true}).count(),0,'Revoked Location remained visible after canonical reload');
    assert.equal(await staffPage.getByText(`${tag} Location Beta Updated`,{exact:true}).count(),0,'Unassigned sibling Location leaked after revocation');
    assert.equal(await staffPage.getByText(`${tag} Browser Guest`,{exact:true}).count(),0,'Operational Booking data leaked into zero-Location gate');
    assert.equal(await staffPage.getByRole('button',{name:'Tạo đặt chỗ mới'}).count(),0,'Booking action leaked into zero-Location gate');
    assert.equal(await staffPage.getByRole('button',{name:'Thêm nhân sự mới'}).count(),0,'People administration leaked into zero-Location gate');
    assert.equal(await staffPage.getByText('Nhiệm vụ & Công việc',{exact:true}).count(),0,'Task workspace leaked into zero-Location gate');
    assert.equal(await staffPage.getByText('Bảo trì & Sự cố',{exact:true}).count(),0,'Maintenance workspace leaked into zero-Location gate');
    if(shots) await staffPage.screenshot({path:`${shots}/revocation-zero-location-gate.png`,fullPage:true});
  }finally{
    await staffContext.close();
  }
});

await check('Responsive: 320/390/430/768/1024/1440, off-canvas and reachable controls',async()=>{
  for(const width of [320,390,430,768,1024,1440]){
    await page.setViewportSize({width,height:800});
    await page.goto(baseUrl,{waitUntil:'domcontentloaded'});
    await page.locator('main').waitFor({state:'visible',timeout:20000});
    const actualWidth=await page.evaluate(()=>window.innerWidth);
    assert.equal(actualWidth,width,`viewport width did not settle at ${width}`);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(overflow<=2,`root horizontal overflow ${overflow}px at ${width}`);
    if(width<768){
      const menu=page.getByRole('button',{name:'Mở menu chính'});
      await menu.waitFor({state:'visible',timeout:10000});
      await menu.click();
      await page.getByRole('dialog',{name:'Menu chính'}).waitFor({state:'visible'});
      await page.keyboard.press('Escape');
    }
    await shot(`viewport-${width}`);
  }
});

await check('Browser logout leaves signed-out gate with no previous operational UI',async()=>{
  await page.setViewportSize({width:1440,height:900});
  await logout();
  assert.ok(await page.getByRole('button',{name:'Đăng nhập'}).isVisible());
  assert.equal(await page.getByText('Nhật ký hoạt động',{exact:true}).count(),0);
});

console.log('FULL_PRODUCT_BROWSER_UAT_RESULTS',JSON.stringify(results));
console.log('FULL_PRODUCT_BROWSER_UAT_PASS',results.length);
await context.close();
await browser.close();
