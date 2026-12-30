"""Sample farm content for a new trial. All documents are marked sample=True."""
import uuid

CURRENT_SEED_VERSION = 1
SAMPLE_FEEDS = [{'name': 'mais trinciato aziendale', 'category': 'forage', 'pricePerKg': 0.07, 'moisturePct': 76.97, 'isAvailable': True, 'nutrients': {'proteina': 7.04, 'ee': 2.91, 'amido': 26.66, 'zuccheri': 0.07, 'ceneri': 4.56, 'aNDF': 44.76, 'uNDF': 10.35, 'ADF': 28.38, 'ADL': 3.17}, 'sample': True}, {'name': 'frumento trinciato', 'category': 'forage', 'pricePerKg': 0.09, 'moisturePct': 76.97, 'isAvailable': True, 'nutrients': {'proteina': 9.26, 'ee': 2.29, 'amido': 4.26, 'zuccheri': 0.0, 'ceneri': 7.52, 'aNDF': 63.18, 'uNDF': 10.0, 'ADF': 37.53, 'ADL': 5.15}, 'sample': True}, {'name': 'fieno secco', 'category': 'forage', 'pricePerKg': 0.25, 'moisturePct': 7.9, 'isAvailable': True, 'nutrients': {'proteina': 8.0, 'ee': 1.6, 'amido': 0.0, 'zuccheri': 5.33, 'ceneri': 7.5, 'aNDF': 63.0, 'uNDF': 15.3, 'ADF': 40.0, 'ADL': 6.4}, 'sample': True}, {'name': 'soia 70/30', 'category': 'concentrate', 'pricePerKg': 0.49, 'moisturePct': 10.4, 'isAvailable': True, 'nutrients': {'proteina': 45.25, 'ee': 7.59, 'amido': 6.46, 'zuccheri': 9.86, 'ceneri': 7.16, 'aNDF': 6.88, 'uNDF': 1.72, 'ADF': 0.0, 'ADL': 0.0}, 'sample': True}, {'name': 'mais 70/30', 'category': 'concentrate', 'pricePerKg': 0.3, 'moisturePct': 12.07, 'isAvailable': True, 'nutrients': {'proteina': 8.46, 'ee': 3.28, 'amido': 74.49, 'zuccheri': 2.3, 'ceneri': 1.41, 'aNDF': 12.11, 'uNDF': 3.03, 'ADF': 0.0, 'ADL': 0.0}, 'sample': True}, {'name': 'nucleo enzian', 'category': 'concentrate', 'pricePerKg': 0.8, 'moisturePct': 7.24, 'isAvailable': True, 'nutrients': {'proteina': 23.7, 'ee': 15.7, 'amido': 1.97, 'zuccheri': 4.54, 'ceneri': 32.72, 'aNDF': 7.56, 'uNDF': 1.89, 'ADF': 0.0, 'ADL': 0.0}, 'sample': True}, {'name': 'melasso', 'category': 'concentrate', 'pricePerKg': 0.32, 'moisturePct': 30.5, 'isAvailable': True, 'nutrients': {'proteina': 9.78, 'ee': 0.13, 'amido': 0.1, 'zuccheri': 60.5, 'ceneri': 8.0, 'aNDF': 0.13, 'uNDF': 0.03, 'ADF': 0.0, 'ADL': 0.0}, 'sample': True}, {'name': 'mangime milk life progeo', 'category': 'concentrate', 'pricePerKg': 0.45, 'moisturePct': 12.44, 'isAvailable': True, 'nutrients': {'proteina': 20.5, 'ee': 4.14, 'amido': 35.64, 'zuccheri': 5.89, 'ceneri': 7.11, 'aNDF': 17.93, 'uNDF': 4.48, 'ADF': 0.0, 'ADL': 0.0}, 'sample': True}]

SAMPLE_FEED_NAMES = {
    "en": (
        "Farm corn silage",
        "Wheat silage",
        "Dry hay",
        "Soybean meal 70/30",
        "Corn grain 70/30",
        "Enzian concentrate",
        "Molasses",
        "Progeo Milk Life feed",
    ),
    "it": tuple(feed["name"] for feed in SAMPLE_FEEDS),
}


SAMPLE_QUANTITIES = [10.66, 7.53, 5.02, 4.39, 10.04, 3.76, 1.88, 5.02]


def seed_sample_data(batch, farm_id: str, db, language: str = "en") -> None:
    """Write sample feeds, recipe, recipe lines and group into one batch.

    All ids are deterministic so the recipe lines can reference the feeds
    without reading anything back. This is a pure batch writer: no reads.
    Sample feed names follow the user's language: English for `en`, Italian
    for `it`. The sample recipe and group names are already English.
    """
    from firebase_admin import firestore

    recipe_id = f"{farm_id}-sample-recipe-lattazione"
    group_id = f"{farm_id}-sample-group-lattazione"
    names = SAMPLE_FEED_NAMES.get(language, SAMPLE_FEED_NAMES["en"])
    lines = []
    for index, (feed, kg) in enumerate(zip(SAMPLE_FEEDS, SAMPLE_QUANTITIES)):
        feed_id = f"{farm_id}-sample-feed-{index:02d}"
        feed_name = names[index]
        batch.set(db.collection("feeds").document(feed_id), {
            "farmId": farm_id, **{**feed, "name": feed_name},
        })
        lines.append({
            "feedId": feed_id,
            "feedName": feed_name,
            "feedCategory": feed["category"],
            "kgAsFed": kg,
            "kgDM": kg * (1 - feed["moisturePct"] / 100),
            "cost": kg * feed["pricePerKg"],
        })

    batch.set(db.collection("recipes").document(recipe_id), {
        "farmId": farm_id,
        "name": "Sample Lactating Ration",
        "animalGroupId": "lactating",
        "totalAsFed": sum(line["kgAsFed"] for line in lines),
        "totalDM": sum(line["kgDM"] for line in lines),
        "cost": sum(line["cost"] for line in lines),
        "animalCount": 60,
        "nutrientAnalysis": {},
        "sample": True,
        "createdAt": firestore.SERVER_TIMESTAMP,
        "updatedAt": firestore.SERVER_TIMESTAMP,
    })
    for index, line in enumerate(lines):
        batch.set(
            db.collection("recipes").document(recipe_id).collection("feeds")
              .document(f"{recipe_id}-line-{index:02d}"),
            line,
        )
    batch.set(db.collection("farms").document(farm_id).collection("groups").document(group_id), {
        "farmId": farm_id,
        "name": "Sample Lactating Group",
        "animalGroupId": "lactating",
        "headCount": 60,
        "activeRecipeId": recipe_id,
        "externalId": None,
        "sample": True,
        "createdAt": firestore.SERVER_TIMESTAMP,
        "updatedAt": firestore.SERVER_TIMESTAMP,
    })
