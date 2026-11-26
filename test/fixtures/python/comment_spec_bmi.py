def calculate_bmi(weight_kg, height_cm):
    """Return a BMI value and its category."""
    # Return the rounded BMI and the corresponding category together.
    # height_m = height_cm / 1000
    height_m = height_cm / 100
    bmi = round(weight_kg / (height_m ** 2), 2)
    if bmi < 18.5:
        status = '體重過輕'
    elif 18.5 <= bmi < 24:
        status = '健康體位'
    elif 24 <= bmi < 27:
        status = '體重過重'
    else:
        status = '肥胖'
    return bmi, status
