import {test} from 'node:test';import assert from 'node:assert/strict';
import {monthBounds,dateInPeriod,validOptionalDateRange} from '../lib/finance-period.ts';

test('período opcional do veículo aceita datas isoladas e rejeita inversão ou data inexistente',()=>{
 assert.equal(validOptionalDateRange('',''),true);
 assert.equal(validOptionalDateRange('2026-12-03',''),true);
 assert.equal(validOptionalDateRange('','2026-12-03'),true);
 assert.equal(validOptionalDateRange('2026-12-03','2026-12-03'),true);
 assert.equal(validOptionalDateRange('2026-12-04','2026-12-03'),false);
 assert.equal(validOptionalDateRange('2026-02-30','2026-03-01'),false);
});
test('whole month handles leap years and year boundaries',()=>{assert.deepEqual(monthBounds('2024-02'),{start:'2024-02-01',end:'2024-02-29'});assert.equal(monthBounds('2025-02').end,'2025-02-28');assert.equal(monthBounds('2026-12').end,'2026-12-31');assert.equal(monthBounds('2026-13'),null);});
test('period is inclusive and rejects missing, invalid and reversed dates',()=>{assert.equal(dateInPeriod('2026-10-01','2026-10-01','2026-10-31'),true);assert.equal(dateInPeriod('2026-10-31','2026-10-01','2026-10-31'),true);for(const date of [undefined,'','2026-09-30','2026-11-01','2026-02-30'])assert.equal(dateInPeriod(date,'2026-10-01','2026-10-31'),false);assert.equal(dateInPeriod('2026-10-10','2026-10-31','2026-10-01'),false);});
