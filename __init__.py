import os
import folder_paths


class ImageNote:
    """A note node with an image preview on top, a note box below it,
    and a one-line seed field with a copy button (added by the JS).
    No inputs or outputs, so it never runs during a queued prompt."""

    @classmethod
    def INPUT_TYPES(cls):
        input_dir = folder_paths.get_input_directory()
        files = [
            f for f in os.listdir(input_dir)
            if os.path.isfile(os.path.join(input_dir, f))
        ]
        if hasattr(folder_paths, "filter_files_content_types"):
            files = folder_paths.filter_files_content_types(files, ["image"])
        else:
            exts = (".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tif", ".tiff")
            files = [f for f in files if f.lower().endswith(exts)]

        return {
            "required": {
                # No image_upload here: the JS draws its own preview so it can sit above the text
                "image": (sorted(files),),
                "text": ("STRING", {
                    "multiline": True,
                    "default": "",
                    "dynamicPrompts": False,
                }),
            }
        }

    RETURN_TYPES = ()
    FUNCTION = "noop"
    OUTPUT_NODE = False
    CATEGORY = "utils"

    def noop(self, image, text, **kwargs):
        return ()


NODE_CLASS_MAPPINGS = {"ImageNote": ImageNote}
NODE_DISPLAY_NAME_MAPPINGS = {"ImageNote": "Image Note"}
WEB_DIRECTORY = "./js"
__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]