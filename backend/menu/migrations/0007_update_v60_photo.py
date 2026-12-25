from django.db import migrations

OLD_FLAT_WHITE_URL = "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80"
NEW_V60_URL = "https://images.unsplash.com/photo-1498804103079-a6351b050096?auto=format&fit=crop&w=800&q=80"


def update_v60_photo(apps, schema_editor):
    Product = apps.get_model("menu", "Product")
    Product.objects.filter(
        name="Эфиопия Иргачефф V60",
        image_url=OLD_FLAT_WHITE_URL,
    ).update(image_url=NEW_V60_URL)


def revert_v60_photo(apps, schema_editor):
    Product = apps.get_model("menu", "Product")
    Product.objects.filter(
        name="Эфиопия Иргачефф V60",
        image_url=NEW_V60_URL,
    ).update(image_url=OLD_FLAT_WHITE_URL)


class Migration(migrations.Migration):
    dependencies = [
        ("menu", "0006_cafesettings_table_count"),
    ]

    operations = [
        migrations.RunPython(update_v60_photo, revert_v60_photo),
    ]
