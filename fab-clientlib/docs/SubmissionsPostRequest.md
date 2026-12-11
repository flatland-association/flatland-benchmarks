# SubmissionsPostRequest


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**name** | **str** | Display name of submission. | 
**benchmark_id** | **str** | ID of benchmark this submission belongs to. | 
**submission_data_url** | **str** | URL of submission executable image. | [optional] 
**code_repository** | **str** | URL of submission code repository. | [optional] 
**tags** | **str** | tags. | [optional] 
**test_ids** | **List[str]** | IDs of tests to run. | 
**scenario_ids** | **Dict[str, List[str]]** | Admin only. Scenario IDs to run, per test ID (each key must be in test_ids). A test without a key runs all its scenarios. | [optional] 

## Example

```python
from fab_clientlib.models.submissions_post_request import SubmissionsPostRequest

# TODO update the JSON string below
json = "{}"
# create an instance of SubmissionsPostRequest from a JSON string
submissions_post_request_instance = SubmissionsPostRequest.from_json(json)
# print the JSON string representation of the object
print(SubmissionsPostRequest.to_json())

# convert the object into a dict
submissions_post_request_dict = submissions_post_request_instance.to_dict()
# create an instance of SubmissionsPostRequest from a dict
submissions_post_request_from_dict = SubmissionsPostRequest.from_dict(submissions_post_request_dict)
```
[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)


