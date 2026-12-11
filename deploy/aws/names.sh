# shellcheck shell=bash
# shellcheck disable=SC2034 # the scripts that source this use them
# Names that the workflows' scripts share. Sourced, not run. The roles'
# policies in docs/deploy/aws.md's one-time setup use the same tag, schedule
# group and Debian account, so change them together.

# Every instance, volume and network interface the deploy role creates has
# this tag, and the roles can only terminate instances that have it.
TAG_KEY=app
TAG_VALUE=paranoid

# The schedule group the backstop schedules go in.
SCHEDULE_GROUP=paranoid

# Debian's own AMIs: the account that publishes them, from
# https://wiki.debian.org/Cloud/AmazonEC2Image, and the public SSM parameters
# that name the latest one (…/arm64 and …/amd64).
DEBIAN_ACCOUNT=136693071363
DEBIAN_AMI_PARAMETERS=/aws/service/debian/release/13/latest

# The instance's disk, in GB: the size of Debian's image. prices.json's
# "8 GB gp3 disk" item is for this size, so change both together.
ROOT_VOLUME_GB=8

# Minutes after the end of an instance's lifetime that the backstop schedule
# terminates it, so that the instance can power itself off first. The cost
# check counts them as part of the lifetime.
BACKSTOP_GRACE_MINUTES=5
