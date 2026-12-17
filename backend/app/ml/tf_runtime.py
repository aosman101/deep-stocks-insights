"""
TensorFlow, limited to settings.ml_threads so the website stays responsive while a model
trains on the same machine. The limit must be set before TensorFlow does any work, so
import `tf` from here rather than directly.
"""

import tensorflow as tf

from app.config import settings

try:
    tf.config.threading.set_intra_op_parallelism_threads(settings.ml_threads)
    tf.config.threading.set_inter_op_parallelism_threads(min(2, settings.ml_threads))
except RuntimeError:
    pass   # something else already started TensorFlow in this process

__all__ = ["tf"]
