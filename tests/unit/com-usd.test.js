import {it,expect} from 'vitest';
import {usdLabel,parseRate} from '../../src/online/com-usd.js';
import {DemoCom} from '../../src/online/com-api.js';
it('ARS a USD, redondeo y formato local',()=>{
 expect(usdLabel(150000,1500)).toContain('USD 100,00');
 expect(usdLabel(1,8)).toContain('USD 0,13');
 expect(usdLabel(123,null)).toContain('pendiente');
 expect(parseRate('1.500,75')).toBe(1500.75);
 expect(parseRate('1.500')).toBe(1500);
 expect(parseRate('0')).toBeNull();
 expect(parseRate('-2')).toBeNull();
});
it('solo financiación entra en revisión y E-CHEQ conserva Administración',()=>{
 const ctx={_revCfg:()=>({enabled:true,user:'maxi'}),_revIsReviewer:()=>true,_revAbsent:()=>false};
 const a={kind:'ECHEQ',status:'PENDIENTE',assigned_approver_id:'admin'},b={kind:'FINANCIACION'};
 DemoCom._revOnCreate.call(ctx,a);DemoCom._revOnCreate.call(ctx,b);
 expect(a).toEqual({kind:'ECHEQ',status:'PENDIENTE',assigned_approver_id:'admin'});
 expect(b.status).toBe('REVISION');
});
