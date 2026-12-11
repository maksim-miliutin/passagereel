"""The choices that turn feed messages into punctuality figures, kept in one place.

Each is a proposal the method page states openly, not an official standard.
"""

# On time: at most one minute early and at most five minutes late, in seconds.
EARLY = -60
LATE = 300

# A stop counts as watched only when the collector read a fresh feed on both sides
# of the moment it was due, with no more than this many seconds between the reads.
GAP = 300

# A feed whose own timestamp is this many seconds old when read says nothing new.
STALE = 300

# A trip the feed gives no service day for is placed on the day whose schedule has
# it running within this many seconds of the moment the feed was read.
SLACK = 2 * 3600
