export const CLASS_RULE = 'For positive height: BMI < 18.5 means 體重過輕; 18.5 <= BMI < 24 means 健康體位; 24 <= BMI < 27 means 體重過重; BMI >= 27 means 肥胖.';
export const FORMULA_RULE = 'Compute BMI = weight_kg / (height_cm / 100) ** 2 and return (BMI rounded to 2 decimals, category).';
export const REFERENCE_CODES = [
    'def reference(weight_kg, height_cm):\n    if height_cm <= 0:\n        raise SpecSilent()\n    bmi = weight_kg / (height_cm / 100) ** 2\n',
    'def reference(weight_kg, height_cm):\n    if height_cm == 0:\n        raise ValueError()\n    if height_cm < 0:\n        raise SpecSilent()\n    bmi = weight_kg * 10000 / height_cm ** 2\n',
    'def reference(weight_kg, height_cm):\n    if height_cm <= 0:\n        raise SpecSilent()\n    height_m = height_cm / 100\n    bmi = weight_kg / (height_m * height_m)\n'
].map(prefix => prefix + [
    "    if bmi < 18.5:\n        category = '體重過輕'",
    "    elif bmi < 24:\n        category = '健康體位'",
    "    elif bmi < 27:\n        category = '體重過重'",
    "    else:\n        category = '肥胖'",
    '    return round(bmi, 2), category\n'
].join('\n'));
export function referenceReply(index: number): string {
    return JSON.stringify({ rules: [{ id: 'R1', text: 'BMI formula and rounded tuple', quote: FORMULA_RULE },
        { id: 'R2', text: 'Exclusive upper boundary of each category', quote: CLASS_RULE }], code: REFERENCE_CODES[index] });
}
export function bmiRows(): string {
    return ['(20,100)', '(17,100)', '(24,100)', '(25,100)', '(60,0)', '(30,100)'].map((args, index) => JSON.stringify({
        scenario: `specification example ${index + 1}`, category: index === 4 ? 'error' : index === 2 ? 'boundary' : 'normal',
        args, kwargs: '{}', mocks: '', requirement: '' })).join('\n');
}
