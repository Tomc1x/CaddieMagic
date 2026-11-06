from django.db import migrations

DEFAULTS = ["Blender", "Food processor", "Grater", "Large pot", "Microwave", "Oven", "Pan", "Pressure cooker", "Slow cooker", "Steamer", "Stove", "Wok"]


def add(apps, schema_editor):
    utensil = apps.get_model("recipes", "Utensil")
    for name in DEFAULTS:
        utensil.objects.get_or_create(name=name)


class Migration(migrations.Migration):
    dependencies = [("recipes", "0001_initial")]
    operations = [migrations.RunPython(add, migrations.RunPython.noop)]
