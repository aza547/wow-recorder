import os

CWD = os.path.dirname(__file__)

NAME = "solo_shuffle_mind_control"
LOG = f"{CWD}/../../logs/retail/{NAME}.txt"
OVERRUN = 3
# Newest first: a hostile-flagged ally triggers Restitution in Nagrand,
# and a friendly-flagged opponent dies in Tiger's Peak.
OUTPUT = [
    "Testpov - Solo Shuffle Nagrand (0-1)",
    "Testpov - Solo Shuffle Tiger's Peak (1-0)",
]
SLEEPS = {"ARENA_MATCH_START": 6, "ARENA_MATCH_END": 5}
