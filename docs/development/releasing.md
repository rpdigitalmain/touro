# Releasing Touro

## Prepare a release

Update the version in `package.json` and `package-lock.json` together. Record the release changes and any migration steps in the changelog. The release tag must point to a commit with that version and the publish workflow.

```sh
docker build -t touro-local-test .
docker run --rm touro-local-test
act push -W .github/workflows/ci.yml -j test --matrix os:ubuntu-latest
act push -W .github/workflows/publish.yml --eventpath <event-file> --dryrun
```

For the publication dry run, set `<event-file>` to a JSON file with a tag ref, for example `{"ref":"refs/tags/v2.0.0"}`. This checks workflow scheduling locally. GitHub issues the npm OIDC credentials on a supported hosted runner.

## Publish by pushing a tag

The workflow publishes the package named in `package.json`, currently `@rpdigitalcode/touro`. Confirm that this package authorizes direct publishing from `rpdigitalmain/touro`, workflow `publish.yml`, and environment `npm`. A Trusted Publisher registered for the unscoped package `touro` authorizes a separate package. [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)

After confirming that the version is available on npm, tag the release commit and push the tag. The workflow runs for tags starting with `v`.

```text
git tag -a <tag> <commit> -m "<message>"
git push origin <tag>
```
