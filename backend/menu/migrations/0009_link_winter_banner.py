from django.db import migrations


def link_winter_banner(apps, schema_editor):
    Category = apps.get_model("menu", "Category")
    PromoBanner = apps.get_model("menu", "PromoBanner")
    winter = Category.objects.filter(slug="winter").first()
    if winter:
        PromoBanner.objects.filter(
            title__icontains="Зимнее меню",
            target_category__isnull=True,
        ).update(target_category=winter)


def unlink_winter_banner(apps, schema_editor):
    PromoBanner = apps.get_model("menu", "PromoBanner")
    PromoBanner.objects.filter(title__icontains="Зимнее меню").update(target_category=None)


class Migration(migrations.Migration):
    dependencies = [
        ("menu", "0008_promobanner_target_category"),
    ]

    operations = [
        migrations.RunPython(link_winter_banner, unlink_winter_banner),
    ]
