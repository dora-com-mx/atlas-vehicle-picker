import {createVehiclePickerStateMachine} from '@dora-com-mx/vehicle-picker/core';
import {catalog} from './catalog.mjs';

const picker = createVehiclePickerStateMachine();
const token = picker.beginSearch('Comet', {limit: 5});
picker.receiveSearch(token, await catalog.search(token.query, {limit: token.limit}));
picker.selectById('demo-01');
console.log(picker.snapshot().selection.id); // demo-01
picker.setQuery('2020 Example Comet');
console.log(picker.snapshot().selection); // undefined, even with the same label
