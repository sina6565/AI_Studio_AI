import unittest

from server import validate_manifest


def sample(function=True, form=False):
    return {
        "schemaVersion": 1,
        "project": {"title": "SINA Test World"},
        "room": {"width": 20, "depth": 20, "height": 6, "spawn": [0, 1, 0]},
        "objects": [{
            "id": "hero_cube", "shape": "box", "position": [0, 1, 0],
            "rotation": [0, 0, 0], "scale": [1, 1, 1],
            "color": "#d4af37", "solid": True, "behavior": "spin",
        }],
        "approvals": {"functionApproved": function, "formApproved": form},
    }


class GodotWorkerContractTests(unittest.TestCase):
    def test_function_approval_allows_preview(self):
        manifest = validate_manifest(sample(function=True), require_form=False)
        self.assertEqual(manifest["objects"][0]["behavior"], "spin")

    def test_build_requires_form_approval(self):
        with self.assertRaisesRegex(ValueError, "Form approval"):
            validate_manifest(sample(function=True, form=False), require_form=True)

    def test_build_accepts_both_approvals(self):
        manifest = validate_manifest(sample(function=True, form=True), require_form=True)
        self.assertTrue(manifest["approvals"]["formApproved"])

    def test_function_approval_is_mandatory(self):
        with self.assertRaisesRegex(ValueError, "Function approval"):
            validate_manifest(sample(function=False), require_form=False)

    def test_arbitrary_script_field_is_rejected(self):
        request = sample()
        request["objects"][0]["script"] = "OS.execute('rm -rf /')"
        with self.assertRaisesRegex(ValueError, "unsupported fields"):
            validate_manifest(request)

    def test_unapproved_behavior_is_rejected(self):
        request = sample()
        request["objects"][0]["behavior"] = "run_shell"
        with self.assertRaisesRegex(ValueError, "approved behavior"):
            validate_manifest(request)

    def test_duplicate_object_ids_are_rejected(self):
        request = sample()
        request["objects"].append(dict(request["objects"][0]))
        with self.assertRaisesRegex(ValueError, "unique"):
            validate_manifest(request)

    def test_external_asset_urls_are_rejected(self):
        request = sample()
        request["objects"][0]["assetUrl"] = "https://example.invalid/asset.glb"
        with self.assertRaisesRegex(ValueError, "unsupported fields"):
            validate_manifest(request)

    def test_object_count_is_bounded(self):
        request = sample()
        request["objects"] = [dict(request["objects"][0], id=f"obj_{i}") for i in range(81)]
        with self.assertRaisesRegex(ValueError, "at most 80"):
            validate_manifest(request)


if __name__ == "__main__":
    unittest.main()
