def calculate_bmi(weight_kg: float, height_cm: float):
    """Compute BMI = weight_kg / (height_cm / 100) ** 2 and return (BMI rounded to 2 decimals, category).
    For positive height: BMI < 18.5 means 體重過輕; 18.5 <= BMI < 24 means 健康體位; 24 <= BMI < 27 means 體重過重; BMI >= 27 means 肥胖.
    """
    body_only = 'BODY_ONLY_REFERENCE_MUST_NOT_SEE'
    bmi = weight_kg / (height_cm / 100) ** 2
    if bmi < 18.5:
        category = '體重過輕'
    elif bmi <= 24:
        category = '健康體位'
    elif bmi < 27:
        category = '體重過重'
    else:
        category = '肥胖'
    return round(bmi, 2), category
